-- A 72-hour hot-context window must never be mistaken for task completion.
-- Explicitly unfinished working-memory threads stay open until the user resolves or archives them.
-- Short-lived facts that are not marked unfinished keep their configured retention.

create or replace function public.ourhome_prepare_memory_mark()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.reinforcement_count := greatest(0, coalesce(new.reinforcement_count, 0));

  if coalesce(new.should_continue, false) then
    new.expires_at := null;
  elsif new.expires_at is null then
    new.expires_at := (case
      when tg_op = 'UPDATE' then now()
      else coalesce(new.created_at, now())
    end) + case
      when coalesce(new.importance, 1) >= 4 then interval '90 days'
      when coalesce(new.should_remember, false) then interval '45 days'
      else interval '14 days'
    end;
  end if;

  return new;
end;
$$;

drop trigger if exists memory_marks_prepare_layered_row on public.memory_marks;
create trigger memory_marks_prepare_layered_row
before insert or update on public.memory_marks
for each row execute function public.ourhome_prepare_memory_mark();

-- Restore rows that were marked expired only by the old timer; never infer completion.
update public.memory_marks
set status = 'continued',
    expires_at = null,
    settled_at = null
where status = 'expired'
  and coalesce(should_continue, false) = true;

-- Remove the deadline from all currently open unfinished threads.
update public.memory_marks
set expires_at = null
where status in ('active', 'continued')
  and coalesce(should_continue, false) = true
  and expires_at is not null;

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
    and coalesce(should_continue, false) = false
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

select pg_notify('pgrst', 'reload schema');
