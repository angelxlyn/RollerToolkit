-- Whether a rack can be sold on the marketplace (null = not known yet).
-- Filled by the admin rack paste (marketplace racks are sellable; rack/room data says when it has the flag)
-- and by the racks sheet's "sellable" column (TRUE / FALSE / empty).
alter table public.racks add column if not exists sellable boolean;
