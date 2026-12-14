create table if not exists public.hamsters (
  id                       text primary key,
  name                     text not null,
  slug                     text,
  image                    text,
  set_id                   text,
  generation               smallint check (generation is null or generation between 1 and 3),
  generation_manual        boolean not null default false,
  base_stats               jsonb,
  base_level               integer not null default 1,
  base_manual              boolean not null default false,
  extra_characteristics    jsonb not null default '{}',
  loot_items               jsonb not null default '[]',
  ultimate_abilities       jsonb not null default '[]',
  passive_ability_groups   jsonb not null default '[]',
  detailed                 boolean not null default false,
  background               text,
  skins                    jsonb not null default '[]',
  blog                     text,
  updated_at               timestamptz not null default now()
);

create table if not exists public.hamster_sets (
  id         text primary key,
  name       text not null,
  image      text,
  levels     jsonb not null default '[]',
  members    jsonb not null default '[]',
  updated_at timestamptz not null default now()
);

create table if not exists public.hamster_expeditions (
  id          text primary key,
  name        text not null,
  seconds     integer not null default 0,
  difficulty  numeric not null default 5,
  loot_chance numeric not null default 0,
  loot_value  numeric not null default 0,
  image       text,
  tag         text,
  updated_at  timestamptz not null default now()
);

create index if not exists hamsters_set_idx on public.hamsters (set_id);
create index if not exists hamsters_ultimate_idx on public.hamsters using gin (ultimate_abilities);
create index if not exists hamsters_passive_idx on public.hamsters using gin (passive_ability_groups);

alter table public.hamsters enable row level security;
drop policy if exists "hamsters are public" on public.hamsters;
create policy "hamsters are public" on public.hamsters for select using (true);
alter table public.hamster_sets enable row level security;
drop policy if exists "hamster sets are public" on public.hamster_sets;
create policy "hamster sets are public" on public.hamster_sets for select using (true);
alter table public.hamster_expeditions enable row level security;
drop policy if exists "hamster expeditions are public" on public.hamster_expeditions;
create policy "hamster expeditions are public" on public.hamster_expeditions for select using (true);

do $$
begin
  if to_regclass('public.hamster_species') is not null then
    execute $copy$
      insert into public.hamsters (
        id, name, slug, image, set_id, generation, generation_manual, base_stats,
        base_level, base_manual, extra_characteristics, loot_items,
        ultimate_abilities, passive_ability_groups, detailed, background, skins, blog, updated_at
      )
      select
        id, name, slug, image, set_id, generation, generation_manual, base_stats,
        base_level, base_manual, extra_characteristics, loot_items,
        ultimate_abilities, passive_ability_groups, detailed, background, skins, blog, updated_at
      from public.hamster_species
      on conflict (id) do nothing
    $copy$;
  end if;

  if to_regclass('public.hamster_db') is not null then
    execute $copy$
      insert into public.hamsters (
        id, name, slug, image, set_id, generation, generation_manual, base_stats,
        base_level, base_manual, extra_characteristics, loot_items,
        ultimate_abilities, passive_ability_groups, detailed, background, skins, blog
      )
      select
        species.key,
        coalesce(species.value->>'name', species.key),
        species.value->>'slug',
        species.value->>'image',
        species.value->>'setId',
        nullif(species.value->>'gen', '')::smallint,
        coalesce((species.value->>'genManual')::boolean, false),
        nullif(species.value->'base', 'null'::jsonb),
        coalesce(nullif(species.value->>'baseLevel', '')::integer, 1),
        coalesce((species.value->>'baseManual')::boolean, false),
        coalesce(species.value->'extras', '{}'::jsonb),
        coalesce(species.value->'lootItems', '[]'::jsonb),
        coalesce(species.value->'ultimates', '[]'::jsonb),
        coalesce(species.value->'builder', '[]'::jsonb),
        coalesce((species.value->>'detailed')::boolean, false),
        species.value->>'background',
        coalesce(species.value->'skins', '[]'::jsonb),
        species.value->>'blog'
      from public.hamster_db db
      cross join lateral jsonb_each(coalesce(db.data->'species', '{}'::jsonb)) as species(key, value)
      where db.id = 'main'
      on conflict (id) do nothing
    $copy$;

    execute $copy$
      insert into public.hamster_sets (id, name, image, levels, members)
      select
        set_data->>'id',
        coalesce(set_data->>'name', 'Set'),
        set_data->>'image',
        coalesce(set_data->'levels', '[]'::jsonb),
        coalesce(set_data->'members', '[]'::jsonb)
      from public.hamster_db db
      cross join lateral jsonb_array_elements(coalesce(db.data->'sets', '[]'::jsonb)) as entries(set_data)
      where db.id = 'main' and set_data->>'id' is not null
      on conflict (id) do nothing
    $copy$;

    execute $copy$
      insert into public.hamster_expeditions (
        id, name, seconds, difficulty, loot_chance, loot_value, image, tag
      )
      select
        expedition->>'id',
        coalesce(expedition->>'name', 'Expedition'),
        coalesce(nullif(expedition->>'seconds', '')::integer, 0),
        coalesce(nullif(expedition->>'difficulty', '')::numeric, 5),
        coalesce(nullif(expedition->>'lootChance', '')::numeric, 0),
        coalesce(nullif(expedition->>'lootValue', '')::numeric, 0),
        expedition->>'image',
        expedition->>'tag'
      from public.hamster_db db
      cross join lateral jsonb_array_elements(coalesce(db.data->'expeditions', '[]'::jsonb)) as entries(expedition)
      where db.id = 'main' and expedition->>'id' is not null
      on conflict (id) do nothing
    $copy$;
  end if;
end
$$;

drop table if exists public.hamster_species;
drop table if exists public.hamster_db;
