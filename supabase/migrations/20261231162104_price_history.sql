-- What a card was worth, over time: one row each time its estimated value is set to a new amount.
-- Written by a trigger, so every way of saving a card (form, value page, import, later a pricing source) counts.
create table public.price_history (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id     uuid not null references public.cards (id) on delete cascade,
  value       numeric(10,2) not null check (value >= 0),
  source      text not null default 'manual',
  created_at  timestamptz not null default now()
);

create index price_history_card_id_idx on public.price_history (card_id, created_at desc);
create index price_history_user_id_idx on public.price_history (user_id);

alter table public.price_history enable row level security;

create policy "Users can read their own price history"
  on public.price_history for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can add to their own price history"
  on public.price_history for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- Runs as whoever saves the card, so the policies above apply.
create function public.record_card_value()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.estimated_value is not null
     and (tg_op = 'INSERT' or new.estimated_value is distinct from old.estimated_value) then
    insert into public.price_history (user_id, card_id, value) values (new.user_id, new.id, new.estimated_value);
  end if;
  return null;
end;
$$;

create trigger cards_record_value
  after insert or update of estimated_value on public.cards
  for each row execute function public.record_card_value();
