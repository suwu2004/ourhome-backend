-- Keep only genuinely unfinished work indefinitely.
-- Ordinary short-lived facts should age out of the active memory layer after 72 hours.
-- More durable notes explicitly marked should_remember or importance >= 4 retain their
-- existing longer retention; no existing open thread is changed or deleted.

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
    new.expires_at := coalesce(new.created_at, now()) + case
      when coalesce(new.importance, 1) >= 4 then interval '90 days'
      when coalesce(new.should_remember, false) then interval '45 days'
      else interval '72 hours'
    end;
  end if;

  return new;
end;
$$;

drop trigger if exists memory_marks_prepare_layered_row on public.memory_marks;
create trigger memory_marks_prepare_layered_row
before insert or update on public.memory_marks
for each row execute function public.ourhome_prepare_memory_mark();

-- Short facts already in the active set should obey the new 72-hour lifetime.
-- This only shortens expiry for automatic notes without the durable-memory flag.
update public.memory_marks
set expires_at = least(
  coalesce(expires_at, created_at + interval '72 hours'),
  created_at + interval '72 hours'
)
where status in ('active', 'continued')
  and coalesce(should_continue, false) = false
  and coalesce(should_remember, false) = false
  and coalesce(importance, 1) < 4
  and metadata ? 'assistant_message_id'
  and (expires_at is null or expires_at > created_at + interval '72 hours');

select pg_notify('pgrst', 'reload schema');
