-- Today's hidden bonus quest (same for every player), pasted by an admin once a day.
-- Run once in Supabase → SQL Editor.

create table if not exists public.daily_bonus_quests (
  end_date   timestamptz primary key,             -- when the daily quest resets (RollerCoin's end_date)
  bonus      jsonb not null,                      -- { type, title, count, game_name, unlock_after, rewards: [{ type, amount, currency }] }
  updated_at timestamptz not null default now()
);

alter table public.daily_bonus_quests enable row level security;
create policy "bonus quests are public" on public.daily_bonus_quests for select using (true);
