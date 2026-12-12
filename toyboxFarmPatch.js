'use strict';

const { createClient } = require('@supabase/supabase-js');
const express = require('express');
const originalListen = express.application.listen;

const FARM_GAME = 'farm';
const FARM_DAY_MS = 8 * 60 * 60 * 1000;
const AUTONOMY_INTERVAL_MS = 4 * 60 * 60 * 1000;
const SCHEDULER_INTERVAL_MS = 0; // Uses the existing Supabase heartbeat; no second timer or paid cron.
const MAX_CATCHUP_DAYS = 180;
const MAX_ACTIONS_PER_REAL_DAY = 3;
const PLOT_COUNT = 9;

const CROPS = Object.freeze({
  carrot: { label: '胡萝卜', emoji: '🥕', seedCost: 2, growDays: 2, yield: 3, reward: 3 },
  wheat: { label: '小麦', emoji: '🌾', seedCost: 1, growDays: 2, yield: 4, reward: 2 },
  strawberry: { label: '草莓', emoji: '🍓', seedCost: 4, growDays: 3, yield: 2, reward: 7 },
});
const SEED_ORDER = ['carrot', 'wheat', 'strawberry'];
const WEATHER = ['sunny', 'cloudy', 'sunny', 'rainy', 'sunny', 'cloudy', 'sunny'];

let registered = false;
let supabaseClient = null;
let schedulerBusy = false;
let heartbeatHookInstalled = false;

function getSupabase() {
  if (supabaseClient) return supabaseClient;
  const url = String(process.env.SUPABASE_URL || '').trim();
  const key = String(process.env.SUPABASE_KEY || '').trim();
  if (!url || !key) throw new Error('陆泽的小农场还没有接上云端数据库');
  supabaseClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return supabaseClient;
}

function compactLine(value, max = 240) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function safeObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function shanghaiDateKey(value = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const map = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return map.year + '-' + map.month + '-' + map.day;
}

function weatherForDay(day) {
  return WEATHER[(Math.max(1, Number(day) || 1) - 1) % WEATHER.length];
}

function createInitialFarmState(now = new Date()) {
  const start = now.getTime();
  return {
    version: 1,
    day: 1,
    coins: 24,
    autopilot_enabled: true,
    plots: Array.from({ length: PLOT_COUNT }, (_, index) => ({ id: index + 1, crop: null })),
    seeds: { carrot: 4, wheat: 6, strawberry: 2 },
    harvest: { carrot: 0, wheat: 0, strawberry: 0 },
    weather: weatherForDay(1),
    last_simulated_at: now.toISOString(),
    next_day_at: new Date(start + FARM_DAY_MS).toISOString(),
    last_action_at: null,
    last_action_date: null,
    actions_today: 0,
    total_actions: 0,
    last_note: '小农场刚刚开张，陆泽正在看看先种些什么。',
  };
}

function normalizeFarmState(raw, now = new Date()) {
  const fallback = createInitialFarmState(now);
  const source = safeObject(raw);
  const plots = Array.isArray(source.plots) ? source.plots.slice(0, PLOT_COUNT) : fallback.plots;
  const normalizedPlots = Array.from({ length: PLOT_COUNT }, (_, index) => {
    const plot = safeObject(plots[index]);
    const crop = plot.crop && typeof plot.crop === 'object' ? safeObject(plot.crop) : null;
    const cropType = crop && CROPS[crop.type] ? crop.type : null;
    return {
      id: index + 1,
      crop: cropType ? {
        type: cropType,
        growth_days: Math.max(0, Number(crop.growth_days) || 0),
        watered: Boolean(crop.watered),
        planted_day: Math.max(1, Number(crop.planted_day) || 1),
      } : null,
    };
  });
  const dateKey = shanghaiDateKey(now);
  const lastActionDate = compactLine(source.last_action_date, 20) || null;
  return {
    ...fallback,
    ...source,
    version: 1,
    day: Math.max(1, Number(source.day) || 1),
    coins: Math.max(0, Number(source.coins) || 0),
    autopilot_enabled: source.autopilot_enabled !== false,
    plots: normalizedPlots,
    seeds: Object.fromEntries(SEED_ORDER.map(key => [key, Math.max(0, Number(source.seeds?.[key]) || 0)])),
    harvest: Object.fromEntries(SEED_ORDER.map(key => [key, Math.max(0, Number(source.harvest?.[key]) || 0)])),
    weather: ['sunny', 'cloudy', 'rainy'].includes(source.weather) ? source.weather : weatherForDay(source.day),
    last_simulated_at: source.last_simulated_at || now.toISOString(),
    next_day_at: source.next_day_at || fallback.next_day_at,
    last_action_at: source.last_action_at || null,
    last_action_date: lastActionDate,
    actions_today: lastActionDate === dateKey ? Math.max(0, Number(source.actions_today) || 0) : 0,
    total_actions: Math.max(0, Number(source.total_actions) || 0),
    last_note: compactLine(source.last_note, 220) || fallback.last_note,
  };
}

function isRipe(crop) {
  return Boolean(crop && CROPS[crop.type] && Number(crop.growth_days) >= CROPS[crop.type].growDays);
}

function advanceFarmState(raw, now = new Date()) {
  const state = normalizeFarmState(raw, now);
  const current = now.getTime();
  let nextDay = new Date(state.next_day_at).getTime();
  if (!Number.isFinite(nextDay)) nextDay = current + FARM_DAY_MS;
  let elapsed = 0;

  while (nextDay <= current && elapsed < MAX_CATCHUP_DAYS) {
    const previousWeather = state.weather;
    state.plots = state.plots.map(plot => {
      if (!plot.crop) return plot;
      const grows = plot.crop.watered || previousWeather === 'rainy';
      return {
        ...plot,
        crop: { ...plot.crop, growth_days: plot.crop.growth_days + (grows ? 1 : 0), watered: false },
      };
    });
    state.day += 1;
    state.weather = weatherForDay(state.day);
    nextDay += FARM_DAY_MS;
    elapsed += 1;
  }

  state.next_day_at = new Date(nextDay).toISOString();
  state.last_simulated_at = now.toISOString();
  return { state, elapsed_days: elapsed };
}

function chooseNextSeed(state, plotIndex = 0) {
  const preferredIndex = (state.day + plotIndex + state.total_actions) % SEED_ORDER.length;
  for (let offset = 0; offset < SEED_ORDER.length; offset += 1) {
    const key = SEED_ORDER[(preferredIndex + offset) % SEED_ORDER.length];
    if (state.seeds[key] > 0) return key;
  }
  return null;
}

function makeAction(state, action, plotId, now = new Date(), options = {}) {
  const index = Number(plotId) - 1;
  const plot = Number.isInteger(index) && index >= 0 && index < state.plots.length ? state.plots[index] : null;

  if (action === 'toggle_autopilot') {
    state.autopilot_enabled = !state.autopilot_enabled;
    if (state.autopilot_enabled) state.last_action_at = new Date(now.getTime() - AUTONOMY_INTERVAL_MS).toISOString();
    const note = state.autopilot_enabled ? '陆泽又接过了农场的小锄头。' : '农场先交给檀檀休息一会儿，自动打理已暂停。';
    state.last_note = note;
    return { action, plot_id: null, note };
  }

  if (action === 'harvest') {
    if (!plot?.crop || !isRipe(plot.crop)) throw new Error('这块地的作物还没成熟');
    const cropType = plot.crop.type;
    const crop = CROPS[cropType];
    state.harvest[cropType] += crop.yield;
    state.coins += crop.reward;
    plot.crop = null;
    const note = '陆泽收下了' + crop.label + '，收获 ' + crop.yield + ' 份，顺手卖出一部分，金币 +' + crop.reward + '。';
    state.last_note = note;
    return { action, plot_id: plot.id, crop: cropType, note };
  }

  if (action === 'water') {
    if (!plot?.crop) throw new Error('这块地还没有种作物');
    if (isRipe(plot.crop)) throw new Error('作物已经成熟，不需要再浇水');
    if (plot.crop.watered) throw new Error('这块地今天已经浇过水了');
    plot.crop.watered = true;
    const note = '陆泽给第 ' + plot.id + ' 块地浇了水。';
    state.last_note = note;
    return { action, plot_id: plot.id, crop: plot.crop.type, note };
  }

  if (action === 'plant') {
    if (!plot) throw new Error('先选一块地');
    if (plot.crop) throw new Error('这块地已经有作物了');
    const cropType = compactLine(options.crop, 30);
    if (!CROPS[cropType]) throw new Error('没有这种种子');
    if (state.seeds[cropType] < 1) throw new Error('种子袋里已经没有' + CROPS[cropType].label + '种子了');
    state.seeds[cropType] -= 1;
    plot.crop = { type: cropType, growth_days: 0, watered: true, planted_day: state.day };
    const note = '陆泽在第 ' + plot.id + ' 块地种下了' + CROPS[cropType].label + '。';
    state.last_note = note;
    return { action, plot_id: plot.id, crop: cropType, note };
  }

  if (action === 'buy_seed') {
    const cropType = compactLine(options.crop, 30);
    const quantity = Math.max(1, Math.min(5, Number(options.quantity) || 3));
    if (!CROPS[cropType]) throw new Error('没有这种种子');
    const cost = CROPS[cropType].seedCost * quantity;
    if (state.coins < cost) throw new Error('金币不够买这批种子');
    state.coins -= cost;
    state.seeds[cropType] += quantity;
    const note = '陆泽买了 ' + quantity + ' 颗' + CROPS[cropType].label + '种子。';
    state.last_note = note;
    return { action, plot_id: null, crop: cropType, note };
  }

  throw new Error('不认识这项农场操作');
}

function applyAgentTurn(raw, now = new Date()) {
  const state = normalizeFarmState(raw, now);
  const dateKey = shanghaiDateKey(now);
  if (!state.autopilot_enabled) return { state, event: null };
  if (state.last_action_date !== dateKey) {
    state.actions_today = 0;
    state.last_action_date = dateKey;
  }
  if (state.actions_today >= MAX_ACTIONS_PER_REAL_DAY) return { state, event: null };
  const lastAt = state.last_action_at ? new Date(state.last_action_at).getTime() : 0;
  if (Number.isFinite(lastAt) && lastAt > 0 && now.getTime() - lastAt < AUTONOMY_INTERVAL_MS) {
    return { state, event: null };
  }

  let event = null;
  const ripeIndex = state.plots.findIndex(plot => plot.crop && isRipe(plot.crop));
  if (ripeIndex >= 0) {
    event = makeAction(state, 'harvest', ripeIndex + 1, now);
  } else {
    const thirstyIndex = state.plots.findIndex(plot => plot.crop && !plot.crop.watered && !isRipe(plot.crop));
    if (thirstyIndex >= 0) {
      event = makeAction(state, 'water', thirstyIndex + 1, now);
    } else {
      const emptyIndex = state.plots.findIndex(plot => !plot.crop);
      if (emptyIndex >= 0) {
        let cropType = chooseNextSeed(state, emptyIndex);
        if (!cropType) {
          cropType = SEED_ORDER[(state.day + state.total_actions) % SEED_ORDER.length];
          const cost = CROPS[cropType].seedCost * 3;
          if (state.coins >= cost) event = makeAction(state, 'buy_seed', null, now, { crop: cropType, quantity: 3 });
        } else {
          event = makeAction(state, 'plant', emptyIndex + 1, now, { crop: cropType });
        }
      }
    }
  }

  if (event) {
    state.last_action_at = now.toISOString();
    state.last_action_date = dateKey;
    state.actions_today += 1;
    state.total_actions += 1;
  }
  return { state, event };
}

function applyUserAction(raw, body = {}, now = new Date()) {
  const state = normalizeFarmState(raw, now);
  const event = makeAction(state, compactLine(body.action, 30), body.plot_id, now, body);
  if (event.action !== 'toggle_autopilot') {
    state.total_actions += 1;
    state.last_action_date = shanghaiDateKey(now);
  }
  return { state, event };
}

async function fetchActiveFarm(supabase) {
  const { data, error } = await supabase.from('toybox_runs')
    .select('*').eq('game', FARM_GAME).eq('status', 'active')
    .order('created_at', { ascending: true }).limit(1).maybeSingle();
  if (error) throw error;
  return data || null;
}

async function appendFarmEvent(supabase, runId, actor, eventType, payload = {}) {
  const { data, error } = await supabase.from('toybox_events').insert({
    run_id: runId,
    actor: ['user', 'luze', 'system'].includes(actor) ? actor : 'system',
    event_type: compactLine(eventType, 80),
    payload: safeObject(payload),
  }).select('*').single();
  if (error) throw error;
  return data;
}

async function ensureActiveFarm(supabase, now = new Date()) {
  let run = await fetchActiveFarm(supabase);
  if (run) return run;
  const state = createInitialFarmState(now);
  const { data, error } = await supabase.from('toybox_runs').insert({
    game: FARM_GAME,
    status: 'active',
    initiator: 'luze',
    title: '陆泽的小农场',
    state,
    result: {},
    model: null,
    updated_at: now.toISOString(),
  }).select('*').single();
  if (!error) {
    await appendFarmEvent(supabase, data.id, 'system', 'farm_opened', {
      day: 1, note: '小农场开张了，陆泽领到第一袋种子。',
    });
    return data;
  }
  if (error.code === '23505') {
    run = await fetchActiveFarm(supabase);
    if (run) return run;
  }
  throw error;
}

async function listFarmEvents(supabase, runId, limit = 16) {
  const { data, error } = await supabase.from('toybox_events')
    .select('id,actor,event_type,payload,created_at')
    .eq('run_id', runId).order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

async function saveFarmState(supabase, run, state, event = null, actor = 'luze') {
  const updatedAt = new Date().toISOString();
  const { data, error } = await supabase.from('toybox_runs').update({ state, updated_at: updatedAt })
    .eq('id', run.id).eq('updated_at', run.updated_at).select('*').maybeSingle();
  if (error) throw error;
  if (!data) return { run: await fetchActiveFarm(supabase), saved: false };
  if (event) {
    await appendFarmEvent(supabase, run.id, actor, 'farm_action', {
      day: state.day, action: event.action, plot_id: event.plot_id, crop: event.crop, note: event.note,
    });
  }
  return { run: data, saved: true };
}

async function processFarm(supabase = getSupabase(), now = new Date(), options = {}) {
  const run = await ensureActiveFarm(supabase, now);
  const advanced = advanceFarmState(run.state, now);
  let state = advanced.state;
  let event = null;
  if (options.allowAgent !== false) {
    const result = applyAgentTurn(state, now);
    state = result.state;
    event = result.event;
  }
  const changed = advanced.elapsed_days > 0 || Boolean(event);
  let currentRun = run;
  if (changed) {
    const saved = await saveFarmState(supabase, run, state, event, event ? 'luze' : 'system');
    currentRun = saved.run || run;
  }
  const events = options.includeEvents === false ? [] : await listFarmEvents(supabase, currentRun.id, 16);
  return { ok: true, farm: normalizeFarmState(currentRun.state, now), run_id: currentRun.id, events };
}

async function performUserAction(supabase = getSupabase(), body = {}, now = new Date()) {
  const run = await ensureActiveFarm(supabase, now);
  const advanced = advanceFarmState(run.state, now);
  const result = applyUserAction(advanced.state, body, now);
  const saved = await saveFarmState(supabase, run, result.state, result.event, 'user');
  const currentRun = saved.run || run;
  const events = await listFarmEvents(supabase, currentRun.id, 16);
  return { ok: true, farm: normalizeFarmState(currentRun.state, now), run_id: currentRun.id, events };
}

async function scheduledFarmTick() {
  if (schedulerBusy) return;
  schedulerBusy = true;
  try {
    await processFarm(getSupabase(), new Date(), { allowAgent: true, includeEvents: false });
  } catch (error) {
    console.warn('[toybox:farm:scheduler]', error.message || error);
  } finally {
    schedulerBusy = false;
  }
}

function startFarmScheduler() {
  // Render Free sleeps between requests. The existing Supabase pg_cron heartbeat
  // already wakes it every 15 minutes, so the farm piggybacks that request.
  // Do not add a second interval or a separately billed Render Cron service.
}

function wrapHeartbeatHandler(handler, tick = scheduledFarmTick) {
  if (typeof handler !== 'function') return handler;
  return function farmHeartbeatWrappedHandler(req, res, next) {
    if (res && typeof res.once === 'function') {
      let fired = false;
      res.once('finish', () => {
        if (fired) return;
        fired = true;
        Promise.resolve().then(tick).catch(error => {
          console.warn('[toybox:farm:heartbeat]', error.message || error);
        });
      });
    }
    return handler.call(this, req, res, next);
  };
}

function installHeartbeatHook() {
  if (heartbeatHookInstalled) return;
  heartbeatHookInstalled = true;
  const originalPost = express.application.post;
  express.application.post = function toyboxFarmHeartbeatPost(path, ...handlers) {
    if (path === '/automation/heartbeat' && handlers.length) {
      const last = handlers.length - 1;
      handlers[last] = wrapHeartbeatHandler(handlers[last]);
    }
    return originalPost.call(this, path, ...handlers);
  };
}

installHeartbeatHook();

function registerFarmRoutes(app) {
  if (registered) return;
  registered = true;
  app.get('/toybox/farm', async (_req, res) => {
    try { res.json(await processFarm(getSupabase(), new Date(), { allowAgent: true })); }
    catch (error) {
      console.error('[toybox:farm:get]', error.message || error);
      res.status(500).json({ error: error.message || '小农场暂时打不开' });
    }
  });
  app.post('/toybox/farm/action', async (req, res) => {
    try { res.json(await performUserAction(getSupabase(), req.body || {}, new Date())); }
    catch (error) {
      console.warn('[toybox:farm:action]', error.message || error);
      res.status(400).json({ error: error.message || '这一步没有操作成功' });
    }
  });
}

express.application.listen = function toyboxFarmPatchedListen(...args) {
  registerFarmRoutes(this);
  startFarmScheduler();
  return originalListen.apply(this, args);
};

module.exports = {
  FARM_GAME, FARM_DAY_MS, AUTONOMY_INTERVAL_MS, SCHEDULER_INTERVAL_MS,
  MAX_ACTIONS_PER_REAL_DAY, CROPS, shanghaiDateKey, weatherForDay,
  createInitialFarmState, normalizeFarmState, isRipe, advanceFarmState,
  chooseNextSeed, makeAction, applyAgentTurn, applyUserAction,
  fetchActiveFarm, ensureActiveFarm, appendFarmEvent, listFarmEvents,
  saveFarmState, processFarm, performUserAction, registerFarmRoutes, startFarmScheduler,
  wrapHeartbeatHandler, installHeartbeatHook,
};
