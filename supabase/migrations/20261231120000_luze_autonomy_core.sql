-- Private role-continuity state for Luze's Main Chat.
-- This is not a user profile or a transcript store. The server role is the only
-- principal allowed to read or write these entries.

create table if not exists public.luze_autonomy_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('topic', 'interest', 'intention', 'reflection')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  content text not null check (char_length(btrim(content)) between 1 and 420),
  importance smallint not null default 2 check (importance between 1 and 3),
  status text not null default 'active' check (status in ('active', 'completed', 'forgotten')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists luze_autonomy_active_priority_idx
  on public.luze_autonomy_entries (status, importance desc, updated_at desc);

alter table public.luze_autonomy_entries enable row level security;

revoke all on table public.luze_autonomy_entries from anon, authenticated;
grant select, insert, update on table public.luze_autonomy_entries to service_role;

comment on table public.luze_autonomy_entries is
  'Private, server-only continuity notes for the Luze persona: open topics, interests, intentions, and durable reflections. Not user personal memory or a chat transcript.';

select pg_notify('pgrst', 'reload schema');
