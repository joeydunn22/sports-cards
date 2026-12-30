-- TEMPORARY: finds out why CardSight doesn't recognize cards. To be dropped, with the code that writes it, once
-- that's known. Holds how each request went and nothing CardSight said about the card (their terms).
create table public.cardsight_log (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  scan_id     uuid,
  -- matched, set_only, not_identified, no_card, failed, no_photo or no_key
  outcome     text not null,
  -- HTTP status, its error text, how many cards it saw, how sure it was, and the request itself.
  details     jsonb not null default '{}'
);

create index cardsight_log_user_id_idx on public.cardsight_log (user_id);

alter table public.cardsight_log enable row level security;

create policy "Users can read their own CardSight log"
  on public.cardsight_log for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can add to their own CardSight log"
  on public.cardsight_log for insert to authenticated
  with check ((select auth.uid()) = user_id);
