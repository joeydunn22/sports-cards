-- Cards described many at once ("2021 Topps complete set") and photographed later: each description is one
-- row, and its cards point at it, so the collection can show them as one entry and undo or change them.
create table public.card_descriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('complete', 'team', 'rainbow')),
  title       text not null check (btrim(title) <> ''),
  -- What was understood (year, sets, team, player…), to build the same list again when it's changed.
  details     jsonb not null default '{}',
  created_at  timestamptz not null default now()
);

create index card_descriptions_user_id_idx on public.card_descriptions (user_id);

alter table public.card_descriptions enable row level security;

create policy "Users can read their own descriptions"
  on public.card_descriptions for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can add their own descriptions"
  on public.card_descriptions for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own descriptions"
  on public.card_descriptions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own descriptions"
  on public.card_descriptions for delete to authenticated
  using ((select auth.uid()) = user_id);

alter table public.cards
  add column description_id uuid references public.card_descriptions (id) on delete set null;
create index cards_description_id_idx on public.cards (description_id) where description_id is not null;

-- Keep the checklist whole. A described card comes from the checklist, so it teaches it nothing: marking
-- hundreds of spots 'collection' would make a full checklist look partial, and deleting the cards again
-- would delete the spots. For other cards, a spot known from a web source keeps its link while a saved card
-- has it (unless the card says another player), and goes back to that source when the card is gone.
create or replace function public.sync_checklist_from_card()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  old_key text;
  new_key text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    old_key := public.checklist_spot_key(old.year, old.set_name, old.insert_name, old.card_number);
    if tg_op = 'DELETE'
       or old_key <> public.checklist_spot_key(new.year, new.set_name, new.insert_name, new.card_number) then
      if not exists (
        select 1 from public.cards c
        where c.user_id = old.user_id
          and c.id <> old.id
          and public.checklist_spot_key(c.year, c.set_name, c.insert_name, c.card_number) = old_key
      ) then
        update public.checklist_entries e set source = 'cardpedia'
        where e.user_id = old.user_id and e.spot_key = old_key and e.source = 'collection'
          and e.source_url like 'https://baseballcardpedia.com/%';
        delete from public.checklist_entries e
        where e.user_id = old.user_id and e.spot_key = old_key and e.source = 'collection';
      end if;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  new_key := public.checklist_spot_key(new.year, new.set_name, new.insert_name, new.card_number);
  if new.description_id is not null and new.front_image_path is null and exists (
    select 1 from public.checklist_entries e where e.user_id = new.user_id and e.spot_key = new_key
  ) then
    return new;
  end if;

  insert into public.checklist_entries
    (user_id, year, set_name, insert_name, card_number, player, team, sport, is_rookie, source)
  values
    (new.user_id, new.year, new.set_name, coalesce(new.insert_name, ''), new.card_number,
     new.player, new.team, new.sport, new.is_rookie, 'collection')
  on conflict (user_id, spot_key) do update set
    year = excluded.year,
    set_name = excluded.set_name,
    insert_name = excluded.insert_name,
    card_number = excluded.card_number,
    player = excluded.player,
    team = coalesce(excluded.team, public.checklist_entries.team),
    sport = excluded.sport,
    is_rookie = excluded.is_rookie,
    source = 'collection',
    source_url = case
      when public.checklist_norm(excluded.player) = public.checklist_norm(public.checklist_entries.player)
      then public.checklist_entries.source_url
    end;
  return new;
exception when others then
  -- The cache is a convenience: a problem here must never stop a card from saving.
  raise warning 'checklist cache not updated: %', sqlerrm;
  return coalesce(new, old);
end
$$;

-- The same for parallels: a described rainbow comes from the set's own list.
create or replace function public.sync_parallels_from_card()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if btrim(coalesce(new.parallel, '')) = '' then
    return new;
  end if;
  if new.description_id is not null and new.front_image_path is null and exists (
    select 1 from public.set_parallels p
    where p.user_id = new.user_id
      and p.parallel_key = public.set_parallel_key(new.year, new.set_name, new.insert_name, new.parallel)
  ) then
    return new;
  end if;
  insert into public.set_parallels (user_id, year, set_name, insert_name, parallel, print_run, source)
  values (new.user_id, new.year, new.set_name, coalesce(new.insert_name, ''), new.parallel, new.print_run, 'collection')
  on conflict (user_id, parallel_key) do update set
    print_run = coalesce(excluded.print_run, public.set_parallels.print_run),
    source = 'collection',
    source_url = case when excluded.print_run is null then public.set_parallels.source_url end
  where public.set_parallels.source <> 'manual';
  return new;
exception when others then
  -- A convenience: a problem here must never stop a card from saving.
  raise warning 'set parallels not updated: %', sqlerrm;
  return new;
end
$$;
