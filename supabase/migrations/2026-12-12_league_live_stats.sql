-- Live league stats (RollerCoin's league-power-distribution-info), uploaded by an admin from the
-- RollerCoin console script. The earnings calculator uses them while they are recent, then falls back
-- to RollerCoin's public daily average.
create table if not exists public.league_live_stats (
  league       text primary key,             -- 'DIAMOND III'
  currencies   jsonb not null default '{}',  -- { eth: { networkPowerGh, perBlock (whole coins), blockTimeSec, code } }
  captured_at  timestamptz not null,         -- when the script read RollerCoin
  updated_at   timestamptz not null default now()
);
alter table public.league_live_stats enable row level security;
drop policy if exists "league live stats are public" on public.league_live_stats;
create policy "league live stats are public" on public.league_live_stats for select using (true);
