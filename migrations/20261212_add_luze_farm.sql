alter table public.toybox_runs
  drop constraint if exists toybox_runs_game_check;

alter table public.toybox_runs
  add constraint toybox_runs_game_check
  check (game in ('harmony', 'drawing', 'secret', 'gomoku', 'farm'));

create unique index if not exists toybox_farm_single_active_idx
  on public.toybox_runs (game)
  where game = 'farm' and status = 'active';
