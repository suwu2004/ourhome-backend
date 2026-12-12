'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const farm = require('../toyboxFarmPatch');

test('farm starts with nine plots and an enabled autonomous caretaker', () => {
  const now = new Date('2026-12-12T00:00:00.000Z');
  const state = farm.createInitialFarmState(now);
  assert.equal(state.plots.length, 9);
  assert.equal(state.autopilot_enabled, true);
  assert.equal(state.seeds.carrot, 4);
  assert.equal(state.last_simulated_at, now.toISOString());
});

test('farm time advances and watered crops grow', () => {
  const start = new Date('2026-12-12T00:00:00.000Z');
  const state = farm.createInitialFarmState(start);
  state.plots[0].crop = { type: 'carrot', growth_days: 0, watered: true, planted_day: 1 };
  const result = farm.advanceFarmState(state, new Date(start.getTime() + farm.FARM_DAY_MS));
  assert.equal(result.elapsed_days, 1);
  assert.equal(result.state.day, 2);
  assert.equal(result.state.plots[0].crop.growth_days, 1);
  assert.equal(result.state.plots[0].crop.watered, false);
});

test('rain can grow crops without manual watering', () => {
  const start = new Date('2026-12-12T00:00:00.000Z');
  const state = farm.createInitialFarmState(start);
  state.weather = 'rainy';
  state.plots[0].crop = { type: 'carrot', growth_days: 0, watered: false, planted_day: 1 };
  const result = farm.advanceFarmState(state, new Date(start.getTime() + farm.FARM_DAY_MS));
  assert.equal(result.state.plots[0].crop.growth_days, 1);
});

test('autonomous play is rate-limited and chooses useful actions', () => {
  const start = new Date('2026-12-12T00:00:00.000Z');
  const state = farm.createInitialFarmState(start);
  const first = farm.applyAgentTurn(state, start);
  assert.equal(first.event.action, 'plant');
  assert.equal(first.state.seeds[first.event.crop], state.seeds[first.event.crop] - 1);
  const tooSoon = farm.applyAgentTurn(first.state, new Date(start.getTime() + 60 * 60 * 1000));
  assert.equal(tooSoon.event, null);
  const later = farm.applyAgentTurn(first.state, new Date(start.getTime() + farm.AUTONOMY_INTERVAL_MS));
  assert.ok(later.event);
  assert.equal(later.state.total_actions, 2);
});

test('ripe crops are harvested before watering or planting', () => {
  const now = new Date('2026-12-12T00:00:00.000Z');
  const state = farm.createInitialFarmState(now);
  state.plots[0].crop = { type: 'carrot', growth_days: 2, watered: false, planted_day: 1 };
  const result = farm.applyAgentTurn(state, now);
  assert.equal(result.event.action, 'harvest');
  assert.equal(result.state.harvest.carrot, 3);
  assert.equal(result.state.coins, 27);
  assert.equal(result.state.plots[0].crop, null);
});

test('autopilot can be paused and resumed manually', () => {
  const now = new Date('2026-12-12T00:00:00.000Z');
  const state = farm.createInitialFarmState(now);
  state.autopilot_enabled = false;
  assert.equal(farm.applyAgentTurn(state, now).event, null);
  const resumed = farm.applyUserAction(state, { action: 'toggle_autopilot' }, now);
  assert.equal(resumed.state.autopilot_enabled, true);
});

test('manual planting and watering validate plot state and crop type', () => {
  const now = new Date('2026-12-12T00:00:00.000Z');
  const state = farm.createInitialFarmState(now);
  assert.throws(() => farm.applyUserAction(state, { action: 'plant', plot_id: 1, crop: 'unknown' }, now), /没有这种种子/);
  assert.throws(() => farm.applyUserAction(state, { action: 'water', plot_id: 1 }, now), /还没有种作物/);
});

test('autonomous turns are capped per Shanghai calendar day', () => {
  const start = new Date('2026-12-12T00:00:00.000Z');
  let state = farm.createInitialFarmState(start);
  let actions = 0;
  for (const hour of [0, 5, 10, 15]) {
    const next = farm.applyAgentTurn(state, new Date(start.getTime() + hour * 60 * 60 * 1000));
    state = next.state;
    if (next.event) actions += 1;
  }
  assert.equal(actions, farm.MAX_ACTIONS_PER_REAL_DAY);
});


test('existing automation heartbeat schedules farm work after the response finishes', async () => {
  let finishHandler = null;
  let tickCount = 0;
  let handlerCalled = false;
  const response = {
    once(event, callback) {
      assert.equal(event, 'finish');
      finishHandler = callback;
    },
  };
  const wrapped = farm.wrapHeartbeatHandler(() => {
    handlerCalled = true;
    return 'heartbeat-ok';
  }, async () => { tickCount += 1; });

  assert.equal(wrapped({}, response), 'heartbeat-ok');
  assert.equal(handlerCalled, true);
  assert.equal(tickCount, 0);
  finishHandler();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(tickCount, 1);
});
