-- When a hamster was released, set by an admin. RollerCoin's ids usually give the order, but not always
-- (The Hamster's id is older than CowHam's and Guile's); a date here wins over the id.
alter table public.hamsters add column if not exists released_on date;
