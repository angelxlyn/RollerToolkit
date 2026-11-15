-- Sets in RollerCoin's own format (from /api/storage/sets/list).
-- Run once in Supabase → SQL Editor. Nothing is deleted: the old table is kept as sets_old.

begin;

-- 1. Keep the old table (name-slug ids, L1–L4 columns) for reference
alter table if exists public.sets rename to sets_old;

-- 2. Miners/racks pointed at the old set ids; drop those links so the new ids can be used.
--    (The miners import will fill set_id with RollerCoin's set ids again.)
do $$
declare r record;
begin
  for r in
    select con.conname, rel.relname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_class ref on ref.oid = con.confrelid
    where con.contype = 'f' and ref.relname = 'sets_old' and rel.relname in ('miners', 'racks')
  loop
    execute format('alter table public.%I drop constraint %I', r.relname, r.conname);
  end loop;
end $$;

-- 3. New table, one row per RollerCoin set
create table public.sets (
  id            text primary key,                 -- RollerCoin set_id
  name          text not null,                    -- title.en
  -- preview picture: https://static.rollercoin.com/static/img/storage/sets/<id>/preview.gif
  levels        jsonb not null default '[]',      -- [{level, condition_type, condition_amount,
                                                  --   bonus_power (Gh/s), percent_power (x100: 500 = 5%)}]
                                                  -- levels stack: each level reached adds its reward
  rc_updated_at timestamptz,                        -- RollerCoin's last_updated
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

-- Anyone can read sets; writes go through the admin API (service role)
alter table public.sets enable row level security;
create policy "sets are public" on public.sets for select using (true);

commit;
