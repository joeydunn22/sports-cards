-- The AI reads an unedited, higher-resolution cut of each card: the touched-up photo is nicer to look at,
-- but correcting its light and glare shifts the colors that tell parallels apart. The raw cuts live in the
-- same bucket (`-raw` in the name) while the card is in the inbox, and are deleted once it's reviewed.
alter table public.card_scans
  add column front_raw_path text,
  add column back_raw_path  text;

-- What the AI read next to what the collector saved, one row per reviewed scan, so its accuracy can be
-- measured and models compared. Written by the app when a scan is saved.
create table public.scan_readings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Kept without its card if the card is deleted later: the reading still counts.
  card_id     uuid references public.cards (id) on delete set null,
  model       text not null,
  -- The AI's full answer (card_scans.extraction): first reading, checks and second look.
  extraction  jsonb not null,
  -- The fields as saved.
  saved       jsonb not null,
  -- Fields the first reading got wrong, and fields still wrong when the card came up for review.
  first_wrong text[] not null default '{}',
  final_wrong text[] not null default '{}',
  created_at  timestamptz not null default now()
);

create index scan_readings_user_id_created_at_idx on public.scan_readings (user_id, created_at);
create index scan_readings_card_id_idx on public.scan_readings (card_id);

alter table public.scan_readings enable row level security;

create policy "Users can read their own scan readings"
  on public.scan_readings for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can add their own scan readings"
  on public.scan_readings for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own scan readings"
  on public.scan_readings for delete to authenticated
  using ((select auth.uid()) = user_id);
