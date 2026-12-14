-- A hamster's place in the release order (1 = oldest), set in admin. It replaces the release date:
-- RollerCoin's dates can be when a hamster was added to their database, not when it came out.
-- Hamsters without one come after, in RollerCoin's id order.
alter table public.hamsters add column if not exists sort_order integer;
