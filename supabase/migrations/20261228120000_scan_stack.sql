-- What the collector said about the stack before uploading it: { sport?, year?, set_name? }, all optional
-- text. Null for a mixed stack, and for scans from before this. The AI starts from it when reading the card.
alter table public.card_scans add column stack jsonb;
