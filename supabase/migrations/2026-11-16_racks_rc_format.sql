-- Racks in RollerCoin's format. Run after 2026-11-15_sets_rc_format.sql.
-- Run once in Supabase → SQL Editor. Nothing is deleted: the old table is kept as racks_old.

begin;

alter table if exists public.racks rename to racks_old;

create table public.racks (
  id            text primary key,                 -- RollerCoin rack id (also the picture name)
  name          text not null,                    -- "Alien Rack 8"
  cells         integer not null default 8,       -- miner cells (8 = 4 shelves of 2)
  bonus         integer not null default 0,       -- rack bonus % x100 (50 = 0.5%), applies to miners on it
  set_id        text references public.sets(id) on delete set null,  -- the set this rack belongs to
  released_at   date,                             -- RollerCoin's release date ("date" in the marketplace)
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
-- picture: https://static.rollercoin.com/static/img/market/racks/<id>.png

alter table public.racks enable row level security;
create policy "racks are public" on public.racks for select using (true);

commit;
