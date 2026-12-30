-- 1st Bowman cards (a prospect's first Bowman card) are tracked apart from rookie cards. A card can be
-- either, both or neither.
alter table public.cards
  add column is_first_bowman boolean not null default false;
