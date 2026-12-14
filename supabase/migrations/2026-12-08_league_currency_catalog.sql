-- Add normalized league/currency catalogs while keeping the legacy wide tables
-- available until the application has switched to league_currency_data.

create table if not exists public.leagues (
  id            text primary key, -- RollerCoin league image ID
  name          text not null unique,
  min_power_gh  numeric not null,
  sort_order    integer not null unique
);

create table if not exists public.currencies (
  id          text primary key, -- RollerToolkit currency key
  name        text not null,
  symbol      text not null,
  in_game     boolean not null default false,
  decimals    smallint not null,
  sort_order  integer not null unique
);

create table if not exists public.league_currency_data (
  league_id          text not null references public.leagues(id) on update cascade on delete restrict,
  currency_id        text not null references public.currencies(id) on update cascade on delete restrict,
  block_reward       numeric,
  block_time_seconds numeric,
  updated_at         timestamptz not null default now(),
  primary key (league_id, currency_id)
);

alter table public.leagues enable row level security;
alter table public.currencies enable row level security;
alter table public.league_currency_data enable row level security;

drop policy if exists "leagues are public" on public.leagues;
create policy "leagues are public" on public.leagues for select using (true);
drop policy if exists "currencies are public" on public.currencies;
create policy "currencies are public" on public.currencies for select using (true);
drop policy if exists "league currency data is public" on public.league_currency_data;
create policy "league currency data is public" on public.league_currency_data for select using (true);

insert into public.leagues (id, name, min_power_gh, sort_order) values
  ('68af01ce48490927df92d687', 'BRONZE I',       0,                 1),
  ('68af01ce48490927df92d686', 'BRONZE II',      25000000,          2),
  ('68af01ce48490927df92d685', 'BRONZE III',     50000000,          3),
  ('68af01ce48490927df92d684', 'SILVER I',       100000000,         4),
  ('68af01ce48490927df92d683', 'SILVER II',      150000000,         5),
  ('68af01ce48490927df92d682', 'SILVER III',     250000000,         6),
  ('68af01ce48490927df92d681', 'GOLD I',         800000000,         7),
  ('68af01ce48490927df92d680', 'GOLD II',        1800000000,        8),
  ('68af01ce48490927df92d67f', 'GOLD III',       6000000000,        9),
  ('68af01ce48490927df92d67e', 'PLATINUM I',     20000000000,       10),
  ('68af01ce48490927df92d67d', 'PLATINUM II',    60000000000,       11),
  ('68af01ce48490927df92d67c', 'PLATINUM III',   90000000000,       12),
  ('68af01ce48490927df92d67b', 'DIAMOND I',      180000000000,      13),
  ('68af01ce48490927df92d67a', 'DIAMOND II',     350000000000,      14),
  ('68af01ce48490927df92d679', 'DIAMOND III',    800000000000,      15),
  ('6a846d84d4be9e1aa9a155a0', 'TITAN I',        1600000000000,     16),
  ('6a846d84d4be9e1aa9a155a1', 'TITAN II',       2800000000000,    17),
  ('6a846d84d4be9e1aa9a155a2', 'TITAN III',      5000000000000,    18),
  ('6a846d84d4be9e1aa9a155a3', 'EMERALD I',      24000000000000,    19),
  ('6a846d84d4be9e1aa9a155a4', 'EMERALD II',     150000000000000,   20),
  ('6a846d84d4be9e1aa9a155a5', 'EMERALD III',    1000000000000000,  21),
  ('6a846d84d4be9e1aa9a155a6', 'LEGEND',         100000000000000000,22)
on conflict (id) do update set
  name = excluded.name,
  min_power_gh = excluded.min_power_gh,
  sort_order = excluded.sort_order;

insert into public.currencies (id, name, symbol, in_game, decimals, sort_order) values
  ('rlt',  'RLT',       'RLT',  true,  4,  1),
  ('rst',  'RST',       'RST',  true,  4,  2),
  ('btc',  'Bitcoin',   'BTC',  false, 8,  3),
  ('ltc',  'Litecoin',  'LTC',  false, 6,  4),
  ('bnb',  'BNB',       'BNB',  false, 6,  5),
  ('pol',  'POL',       'POL',  false, 4,  6),
  ('xrp',  'XRP',       'XRP',  false, 4,  7),
  ('doge', 'Dogecoin',  'DOGE', false, 4,  8),
  ('eth',  'Ethereum',  'ETH',  false, 6,  9),
  ('trx',  'TRON',      'TRX',  false, 4,  10),
  ('sol',  'Solana',    'SOL',  false, 6,  11),
  ('algo', 'Algorand',  'ALGO', false, 4,  12),
  ('hmt',  'HMT',       'HMT',  true,  2,  13),
  ('usdt', 'USDT',      'USDT', false, 4,  14)
on conflict (id) do update set
  name = excluded.name,
  symbol = excluded.symbol,
  in_game = excluded.in_game,
  decimals = excluded.decimals,
  sort_order = excluded.sort_order;

-- Convert the existing currency columns into one row per league/currency pair.
with imported as (
  select
    l.id as league_id,
    c.id as currency_id,
    case when jsonb_typeof(reward.value) = 'number' then (reward.value #>> '{}')::numeric end as block_reward,
    null::numeric as block_time_seconds,
    br.updated_at
  from public.block_rewards br
  join public.leagues l on l.name = upper(trim(br.league))
  cross join lateral jsonb_each(
    to_jsonb(br) - 'id' - 'league' - 'league_order' - 'created_at' - 'updated_at'
  ) as reward(key, value)
  join public.currencies c on c.id = reward.key

  union all

  select
    l.id as league_id,
    c.id as currency_id,
    null::numeric as block_reward,
    case when jsonb_typeof(block_time.value) = 'number' then (block_time.value #>> '{}')::numeric end as block_time_seconds,
    bt.updated_at
  from public.block_times bt
  join public.leagues l on l.name = upper(trim(bt.league))
  cross join lateral jsonb_each(
    to_jsonb(bt) - 'id' - 'league' - 'league_order' - 'created_at' - 'updated_at'
  ) as block_time(key, value)
  join public.currencies c on c.id = block_time.key
),
combined as (
  select
    league_id,
    currency_id,
    max(block_reward) as block_reward,
    max(block_time_seconds) as block_time_seconds,
    max(updated_at) as updated_at
  from imported
  group by league_id, currency_id
)
insert into public.league_currency_data (
  league_id, currency_id, block_reward, block_time_seconds, updated_at
)
select league_id, currency_id, block_reward, block_time_seconds, coalesce(updated_at, now())
from combined
where block_reward is not null or block_time_seconds is not null
on conflict (league_id, currency_id) do update set
  block_reward = coalesce(excluded.block_reward, league_currency_data.block_reward),
  block_time_seconds = coalesce(excluded.block_time_seconds, league_currency_data.block_time_seconds),
  updated_at = greatest(league_currency_data.updated_at, excluded.updated_at);
