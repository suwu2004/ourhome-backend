-- Separate retrieval frequency from user-confirmed memory reinforcement.
-- Historical reinforcement_count values are preserved as legacy audit data.

alter table public.memories
  add column if not exists confirmation_count integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'memories_confirmation_count_check'
  ) then
    alter table public.memories
      add constraint memories_confirmation_count_check
      check (confirmation_count >= 0);
  end if;
end $$;

comment on column public.memories.confirmation_count is
  'Number of distinct later confirmations from user-authored memory evidence; retrieval frequency is not confirmation.';
comment on column public.memories.reinforcement_count is
  'Legacy retrieval-derived count retained for audit compatibility; no longer used for ranking or tier promotion.';

create or replace function public.ourhome_prepare_memory_row()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.memory_tier is null or new.memory_tier not in ('temporary', 'episodic', 'core', 'archived') then
    new.memory_tier := case when coalesce(new.is_protected, false) then 'core' else 'episodic' end;
  end if;

  if tg_op = 'INSERT' then
    new.memory_kind := public.ourhome_classify_memory_kind(new.summary);
  elsif new.summary is distinct from old.summary
        or new.memory_kind is null
        or new.memory_kind = 'general' then
    new.memory_kind := public.ourhome_classify_memory_kind(new.summary);
  end if;

  new.confidence := greatest(0, least(1, coalesce(new.confidence, 0.750)));
  new.reinforcement_count := greatest(0, coalesce(new.reinforcement_count, 0));
  new.confirmation_count := greatest(0, coalesce(new.confirmation_count, 0));
  new.source_type := coalesce(new.source_type, nullif(new.metadata ->> 'source_type', ''), 'chat');

  if coalesce(new.is_protected, false) then
    new.memory_tier := 'core';
  end if;

  if new.memory_tier = 'core' then
    new.is_protected := true;
    new.expires_at := null;
    new.last_confirmed_at := coalesce(new.last_confirmed_at, now());
  elsif new.memory_tier = 'archived' then
    new.is_protected := false;
    new.archived_at := coalesce(new.archived_at, now());
  else
    new.is_protected := false;
    new.archived_at := null;
  end if;

  -- Only a trusted application path can set this one-use marker after observing
  -- a distinct user-authored confirmation. Reads and retrieval touches never set it.
  if tg_op = 'UPDATE'
     and coalesce(new.metadata ->> '_ourhome_confirmation_event', 'false') = 'true' then
    new.confirmation_count := greatest(0, coalesce(old.confirmation_count, 0)) + 1;
    new.last_confirmed_at := coalesce(new.last_confirmed_at, now());
    new.metadata := coalesce(new.metadata, '{}'::jsonb) - '_ourhome_confirmation_event';
  end if;

  return new;
end;
$$;

create or replace function public.ourhome_memory_rank_weight_trigger()
returns trigger
language plpgsql
as $$
declare
  base_weight double precision;
  meta jsonb;
begin
  meta := coalesce(new.metadata, '{}'::jsonb);
  if not (meta ? '_ourhome_base_weight') then
    base_weight := least(6.0, greatest(0.0, coalesce(new.weight, 1.0)));
    new.metadata := jsonb_set(meta, '{_ourhome_base_weight}', to_jsonb(base_weight), true);
  else
    base_weight := least(6.0, greatest(0.0, coalesce((meta ->> '_ourhome_base_weight')::double precision, new.weight, 1.0)));
  end if;

  new.weight := public.ourhome_memory_rank_score(
    base_weight,
    new.memory_tier,
    new.memory_kind,
    new.confidence,
    new.confirmation_count,
    new.is_protected,
    new.last_referenced_at,
    new.timestamp
  );
  return new;
end;
$$;

drop trigger if exists ourhome_memory_rank_weight on public.memories;
create trigger ourhome_memory_rank_weight
before insert or update of weight, memory_tier, memory_kind, confidence,
  reinforcement_count, confirmation_count, is_protected, last_referenced_at,
  "timestamp", metadata
on public.memories
for each row execute function public.ourhome_memory_rank_weight_trigger();

create or replace function public.ourhome_consolidate_memory_layers()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  expired_working integer := 0;
  archived_temporary integer := 0;
  promoted_episodic integer := 0;
  promoted_core integer := 0;
  deduplicated integer := 0;
  result jsonb;
begin
  update public.memory_marks
  set status = 'expired',
      settled_at = coalesce(settled_at, now())
  where status in ('active', 'continued')
    and expires_at is not null
    and expires_at <= now();
  get diagnostics expired_working = row_count;

  update public.memories
  set memory_tier = 'archived',
      archived_at = coalesce(archived_at, now())
  where memory_tier = 'temporary'
    and expires_at is not null
    and expires_at <= now();
  get diagnostics archived_temporary = row_count;

  -- A memory becomes episodic only after distinct user-authored confirmations,
  -- not because the assistant repeatedly retrieved it.
  update public.memories
  set memory_tier = 'episodic',
      expires_at = null,
      last_confirmed_at = coalesce(last_confirmed_at, now())
  where memory_tier = 'temporary'
    and confirmation_count >= 3
    and (expires_at is null or expires_at > now());
  get diagnostics promoted_episodic = row_count;

  -- Stable identity/preferences/boundaries/relationship facts need two later
  -- confirmations before they are promoted automatically to core.
  update public.memories
  set memory_tier = 'core',
      is_protected = true,
      confidence = greatest(confidence, 0.900),
      expires_at = null,
      last_confirmed_at = coalesce(last_confirmed_at, now())
  where memory_tier = 'episodic'
    and memory_kind in ('identity', 'preference', 'boundary', 'relationship')
    and confirmation_count >= 2;
  get diagnostics promoted_core = row_count;

  with ranked as (
    select
      id,
      first_value(id) over (
        partition by regexp_replace(lower(trim(summary)), '[[:space:][:punct:]]+', '', 'g')
        order by coalesce(is_protected, false) desc, coalesce(weight, 1) desc, timestamp asc nulls last, id asc
      ) as keeper_id,
      row_number() over (
        partition by regexp_replace(lower(trim(summary)), '[[:space:][:punct:]]+', '', 'g')
        order by coalesce(is_protected, false) desc, coalesce(weight, 1) desc, timestamp asc nulls last, id asc
      ) as duplicate_rank
    from public.memories
    where memory_tier <> 'archived'
      and nullif(trim(summary), '') is not null
  ), duplicates as (
    select id, keeper_id
    from ranked
    where duplicate_rank > 1 and id <> keeper_id
  )
  update public.memories memory
  set memory_tier = 'archived',
      is_protected = false,
      superseded_by = duplicates.keeper_id,
      archived_at = coalesce(memory.archived_at, now())
  from duplicates
  where memory.id = duplicates.id
    and not coalesce(memory.is_protected, false);
  get diagnostics deduplicated = row_count;

  result := jsonb_build_object(
    'expired_working_count', expired_working,
    'archived_temporary_count', archived_temporary,
    'promoted_episodic_count', promoted_episodic,
    'promoted_core_count', promoted_core,
    'deduplicated_count', deduplicated,
    'ran_at', now()
  );

  insert into public.memory_consolidations (
    expired_working_count,
    archived_temporary_count,
    promoted_episodic_count,
    promoted_core_count,
    deduplicated_count,
    details
  ) values (
    expired_working,
    archived_temporary,
    promoted_episodic,
    promoted_core,
    deduplicated,
    result
  );

  return result;
end;
$$;

-- Re-score existing rows from confirmation_count (currently 0) while retaining
-- their old reinforcement_count values in place for audit compatibility.
update public.memories
set confirmation_count = confirmation_count;

select pg_notify('pgrst', 'reload schema');
