-- Short prints: a card whose photo (or some detail) differs from the regular card with the same number.
-- Its own field, so it never blurs into the parallel. Blank means the regular card.
alter table public.cards add column variation text;

-- Topps and Bowman print a code at the end of the legal text on the back ("CODE#CMP104426"), and variations
-- usually have a different one from the base card. Rorz Cards lists what each code means, one page per set
-- (CC BY 4.0, credited in the app). The scan-cards function reads a set's page when a card from it is scanned.
create table public.back_code_pages (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  year        text not null,
  -- The set's name in the page's address, such as topps-chrome-update.
  slug        text not null,
  -- 'done': page read. 'not_found': no page for this set. 'failed': couldn't reach or read it.
  status      text not null check (status in ('done', 'not_found', 'failed')),
  -- [{ "code": "104426", "label": "Base cards and base Refractor parallels" }]
  codes       jsonb not null default '[]',
  source_url  text,
  fetched_at  timestamptz not null default now(),
  unique (user_id, year, slug)
);

alter table public.back_code_pages enable row level security;

create policy "Users can read their own back code pages"
  on public.back_code_pages for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can add their own back code pages"
  on public.back_code_pages for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own back code pages"
  on public.back_code_pages for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own back code pages"
  on public.back_code_pages for delete to authenticated
  using ((select auth.uid()) = user_id);
