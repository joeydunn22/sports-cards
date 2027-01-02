# Sports Card Collection

A private, mobile-first progressive web app (PWA) for cataloging my sports card collection. It has fast card entry, search, sort and filter, and it will later add photos, collection valuation and eBay listing.

## Goals & priorities
1. **Fast data entry from a phone, with the card in hand.** About 500–1,000 cards need to go in from scratch, so entry speed beats everything else in v1.
2. **Find anything quickly:** search, sort and filter on every field.
3. **Private:** single user. Nobody else can read my data.
4. **Flexible:** never hard-code sports, brands or sets. Use free text with autocomplete built from my own existing data.
5. **Definite facts are required, everything else is optional:** player, year, set, card number and sport are required, because every card has them. The yes/no flags are always recorded. Everything else, money fields included, can be left blank.
6. **Consistent card identity:** set, insert and parallel are distinct concepts and must never blur together. See "Card identity" below.

## Tech stack
- **Frontend:** Vite + React + TypeScript (strict mode)
- **Styling:** Tailwind CSS
- **Data table:** TanStack Table **v9**, used for sorting only; filtering is our own `collection.ts`. v9 differs from v8: use `useTable` + `tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns })`, not `useReactTable`/`getCoreRowModel`. Docs matching the installed version ship in `node_modules/@tanstack/react-table/skills/`.
- **Data fetching/cache:** TanStack Query
- **Routing:** React Router with `HashRouter` (GitHub Pages has no SPA fallback)
- **Forms/validation:** React Hook Form + Zod
- **PWA:** `vite-plugin-pwa` (manifest, service worker, installable on iOS and Android)
- **Backend:** Supabase: Postgres, Auth (email + password; no emails are sent, so no SMTP setup is needed), Storage (photos, phase 2), Edge Functions (eBay and pricing, phases 3–4)
- **Hosting:** GitHub Pages from the repo `sports-cards`, deployed by a GitHub Actions workflow on push to `main`. Vite `base` is `/sports-cards/`.
- **Linting:** oxlint
- **Tests:** Vitest + React Testing Library

## Commands
- `npm run dev` starts the local dev server.
- `npm run build` runs the type-check and production build.
- `npm run preview` serves the production build locally (use it to test PWA behavior).
- `npm run lint` runs oxlint (the Vite template default).
- `npm run test` runs Vitest once (`npm run test:watch` keeps it running).
- `npm run gen:types` regenerates `src/lib/database.types.ts` from Supabase.

## Project structure
```
src/
  components/      shared UI: Field, ToggleChip, Icon (inline SVG set), PageHeader, ui.ts (button/panel classes), BackLink,
                   CountBadge (gold square with the number of copies), Layout (bottom tabs on phone, top nav on desktop; hidden on task pages), SavedFlash (check on save),
                   ZoomImage (pinch / double-tap zoom), Lightbox (full screen, swipe front/back), SidePicker (Front | Back, arrows), WholePhoto (shows a photo only once it has fully loaded)
  features/
    auth/          AuthProvider, RequireAuth, LoginPage (email + password)
    cards/
      cardSchema.ts    form values, Zod schema, toCardInput/fromCard, sticky fields
      cardText.ts      cardTitle(), setNameWarning()
      collection.ts    filterCards(), distinctValues(), summarize(), isSold(), groupCards() (Sets/Players/Teams views)
      cardSearch.ts    searchCards(): forgiving search (accents, punctuation, typos) with a closeness score per card
      savedFilters.ts  named filters (chips above the list; stored per device by hooks/useSavedFilters)
      duplicates.ts    findDuplicates(): same card already in the collection (DuplicateNotice.tsx shows it)
      copies.ts        groupCopies(): plain copies as one entry with a count; copiesOf() (CopyPicker.tsx on the card screen)
      describeCards.ts parseDescription() -> Draft -> expandDraft(): many cards from one sentence (complete set, team set, rainbow)
      described.ts     findDescribed(): the photoless card a scan fills in; describedSets() for the collection
      rosters.ts       onTeam(): was a player on that team's card that year (sure, or maybe with the reason)
      DescribePage (/cards/describe, and /cards/describe/:id to change the cards; DescribeCheck, DescribePick, DescribedSets, DescribedNotice, UndoDescribed)
      parallels.ts     matchParallel(): a set's parallel list names the parallel from the print run (and back);
                       parallelOptions(): the form's rainbow picker
      autofill.ts      free fill-in: cardNumberFill() (Card # from the checklist), fillFromCollection()
      nameMatch.ts     loose player-name matching (accents, Jr., small typos)
      spokenCard.ts    parseCardText(): one spoken/typed sentence -> form fields (free, on the phone)
      suggestions.ts   per-field autocomplete lists, last-used sport
      teams.ts         standardTeam(): one spelling per team (by sport and card year), Multiple Teams; teamFixes()
      teamColors.ts    teamColors(): MLB club colours (via standardTeam), onDark = a shade that reads on the background
      useCardTable.ts  TanStack Table columns and sort options
      CardForm (set first, then card, version), QuickEntry (voice box), SetSection, ParallelPicker,
      NewCardPage, CardDetailPage (view first, /cards/:id), EditCardPage (/cards/:id/edit), CollectionPage,
      PhotoEditorPage (AutoFixPanel, CornerEditor, TouchUpCanvas, LightPanel, PhotoFrame), CornerHandles,
      NewPhotoPage (/cards/:id/photo/:side/new: retake a photo or add a missing side; NewPhoto is its screen, shared with the inbox's NewScanPhotoPage),
      CardTable (CardTable + CardList), GroupList, QuickFilters, FilterPanel, CardBadges, TeamWash (.tsx)
    import-export/ cardCsv.ts (CSV <-> cards, validation), ImportExportPage.tsx (sections shown on More)
    scan/          captureState.ts (photos -> card spots, pairing), extraction.ts (AI reading + lookup -> form, cost, inbox sections),
                   scanDefaults.ts (reviewValues()), aiModel.ts, rapidReview.ts (quickSaveBlocker()), accuracy.ts (AI reading vs what I saved), CapturePage, PhotoStep, OutlineEditor,
                   ReviewSheetPage (clean cards a dozen at a time, /scan/sheet), DeckReadout (the deck's fields, answered in place), CropPreview, PairGrid, BulkPage + BulkSheet (many library photos at once, /scan/bulk; bulkPhotos.ts sorts and pairs photos, photoMatch.ts pairs the cards in them, fillIn.ts outlines missed ones), ScanPage (inbox), ReviewScanPage, RapidReviewPage (the ready-card deck, /scan/review)
    sets/          SetsPage (the card database by set: get sets ready, import parallels), SetDetailPage (fix entries,
                   pick a set's Cardpedia page), setIndex.ts (grouping, set keys, set lines, parallels CSV),
                   useSetHelp (the form's per-set parallels + checklist, free Cardpedia lookup), useParallelLookup
                   (form's paid lookup button)
    photos/        TouchUpPage (automatic touch-up, a batch of 8 at a time, before/after review), useTouchUpBatch
    sell/          SellPanel (on the card screen), listing.ts (eBay title and description, splitting off a sold copy)
    value/         ValuePage (/value), ValuePanel (on the card screen), soldSearch.ts, valueTotals.ts
    backup/        BackupPanel, StoragePanel (on More), backupPlan.ts (parts, leftovers), saveFile.ts
    more/          MorePage: team name fixes, import/export, AI model choice, photo touch-up, sign out
  lib/
    supabase.ts    Supabase client (single instance)
    database.types.ts  generated by `npm run gen:types`; don't hand-edit
    zip.ts         makeZip(): uncompressed ZIP files (pure, tested)
    csv.ts         RFC 4180 parse/serialize and download helper
    format.ts      formatSerial()
    feedback.ts    haptic(), flashSaved() (shows SavedFlash), recordSave() / savedThisSession() (cards added this session)
    cardFinder.ts  findCardOutlines(): every card in a photo, any number and layout (pure, tested); findCardAt() for a tap;
                   background.ts learns what the background (carpet, cloth) looks like; cardDetect.ts holds shared pixel helpers
    photos.ts      decodes, crops and compresses in the browser; the photo name markers (-flat, -auto, -glare)
    photoEdit.ts   photo touch-up tools (pure, tested): four corners -> upright card (homography), glare fill (inpaint, by hand only)
    autoTouchUp.ts the automatic pass: cut to the card, then lighting; reports glare, never paints
    glare.ts       hasGlare(): is part of the card blown out to pure white (pure, tested)
    cardEdges.ts   findCardEdges(): a card or its toploader by four straight colour edges (pure, tested); works on carpet
    sharpness.ts   findFlaw(): a card's photo too blurry or glared to read (pure, tested)
    printRun.ts    which way a card's print runs, to save backs the right way up (pure, tested)
    photoLight.ts  lighting (pure, tested): autoLight() (falloff, colour cast, levels), adjustLight() sliders + sharpen
    backgroundTouchUp.ts  finding and touch-up in web workers (touchUpWorker.ts running photoJobs.ts), in place if none
  hooks/           useAuth, usePasskeys (Face ID), useCards, useScans (inbox, upload, AI submit/poll), usePhotos (signed URLs, upload),
                   useSessionState, useSavedFilters, useGoBack, usePageScroll, useSetParallels / useChecklist (one set at a time), useKnownSets (Sets page counts),
                   useDescriptions (described sets, useSetLists), useTeamRoster (MLB's rosters),
                   useCardpedia (imports), usePriceHistory, useStorage (photo files, leftovers)
  dev/             demo.ts: dev-only `?demo` mode with sample cards, for checking the UI without logging in
  types/           domain types (Card, CardInput) derived from DB types
  test/            Vitest setup and the makeCard() test fixture
supabase/
  migrations/      numbered SQL migrations; the source of truth for the schema
  functions/
    scan-cards/    Edge Function: sends inbox photos to Claude as a Message Batch and stores the readings;
                   verify.ts checks every reading against its set's checklist and builds the shortlist
                   for the second look, triage.ts decides which cards get that one second look, rainbow.ts settles a parallel from the
                   print run, slabLabel.ts checks the parallel against the grading label, backCode.ts tells short prints by the code on the back, cache.ts settles cards from the card database first, cardsight.ts compares CardSight's identification, pricing.ts logs costs (all
                   tested by Vitest). Also fetches sets' parallel lists (action "parallels"), and reads baseball
                   sets from Baseball Cardpedia (cardpedia.ts: page matching + parsing, tested; action "cardpedia").
                   Deploy with `npx supabase functions deploy scan-cards --use-api` (no Docker needed).
.github/
  workflows/
    deploy.yml     build + deploy to GitHub Pages on push to main
    keepalive.yml  scheduled ping so the Supabase free tier never pauses
  keepalive.txt    timestamp the keep-alive workflow commits to keep the repo "active"
```

## Data model: `cards` table
Card attributes live as columns on `cards`. Do **not** create separate set or player tables in v1. The whole collection is loaded once (`useCards`, paged past Supabase's 1,000-row cap) and filtered, sorted and summarized on the client. Autocomplete is derived from those loaded cards (distinct values per field). Revisit if the collection grows past a few thousand cards.

| Column | Type | Req | Notes |
|---|---|---|---|
| id | uuid pk | ✓ | default `gen_random_uuid()` |
| user_id | uuid | ✓ | default `auth.uid()`, FK to auth.users |
| player | text | ✓ | |
| year | text | ✓ | text so it can hold "2023-24" for basketball and hockey seasons |
| set_name | text | ✓ | full product name, with no year and no color (see Card identity) |
| insert_name | text | | named insert or subset within the set; blank means a base card |
| parallel | text | | color or finish variant; blank means the base version |
| variation | text | | short print or image variation (SP Image Variation, Golden Mirror); blank means the regular card |
| card_number | text | ✓ | text, because numbers can look like "RC-12" or "BDC-150" |
| sport | text | ✓ | free text with autocomplete; no enum |
| team | text | | |
| is_rookie | boolean | ✓ | default false; true rookie cards only |
| is_first_bowman | boolean | ✓ | default false; a player's 1st Bowman card, separate from RC (a card can be both) |
| is_auto | boolean | ✓ | default false |
| is_relic | boolean | ✓ | default false; any memorabilia (jersey, patch, bat, ball). Patch was merged into it on 2026-10-25 at my request |
| serial_number | int | | the "23" in 23/99 |
| print_run | int | | the "99" in 23/99; a 1/1 is serial 1, print_run 1 |
| quantity | int | ✓ | default 1; a second copy is normally a row of its own, with its own photos |
| is_graded | boolean | ✓ | default false |
| grade_company | text | | PSA, BGS, SGC, CGC… free text with suggestions |
| grade | text | | text so it can hold "10", "9.5" or "Authentic" |
| cert_number | text | | |
| raw_condition | text | | for ungraded cards (e.g. NM, EX) |
| purchase_price | numeric(10,2) | | optional |
| purchase_date | date | | optional |
| estimated_value | numeric(10,2) | | optional; filled in manually now, by the pricing integration later |
| sold_price | numeric(10,2) | | optional |
| sold_date | date | | optional |
| front_image_path / back_image_path | text | | photos in the `card-photos` bucket; `-flat` in the name = already straightened, `-glare` = part of the card lost under glare |
| photos_checked_at | timestamptz | | set when the photos went through the touch-up review (or the photo editor); null = not yet |
| description_id | uuid | | the description it was added from (`card_descriptions`: kind, title and the draft as `details`); null for every other card |
| created_at / updated_at | timestamptz | ✓ | `updated_at` maintained by a trigger |

**Sold cards:** a card counts as sold when `sold_date` or `sold_price` is set. Sold cards are hidden from the default list ("Owned" filter) and excluded from collection totals.

**Display convention:** a serial number shows as `23/99`. Show `print_run` alone as `/99` when the exact number is unknown.

## Card identity: set vs insert vs parallel
These three fields identify a card exactly, and the app must keep them separate:

| Field | What it is | Examples | Never put here |
|---|---|---|---|
| **Set** | The product, as Beckett and eBay list it, minus the year | Topps Finest, Bowman Chrome, Panini Prizm, Donruss Optic, Upper Deck Series 1 | the year, colors, "Refractor", insert names |
| **Insert** | A named subset within the set. Blank means a base card. | Rookie Autographs, Prospect Autographs, Future Stars, Young Guns | parallel colors |
| **Parallel** | A color or finish variant. Blank means the base version. | Refractor, Red Refractor, Silver, Gold Wave | the set name |

Worked example: a red /5 Finest refractor is **Set** `Topps Finest`, **Insert** blank, **Parallel** `Red Refractor`, **Numbered** `/5`. It is *not* set `Topps Finest Refractor` with subset `Red`.

Rules:
- Sets include the brand as printed (`Bowman Chrome`, not `Chrome`), so set names are unambiguous on their own.
- The form shows inline hints with these examples under the Set, Insert and Parallel fields.
- Show a soft, non-blocking warning when the Set field contains a likely parallel word (Refractor, or a color such as Silver, Gold, Red, Blue, Green, Orange, Purple or Black). Some real sets contain those words (such as Topps Gold Label), so the user can always dismiss it.
- Autocomplete for each field draws only from that field's own past values, so a parallel is never suggested as a set.
- **Card title** (used in lists and for future eBay listings): `{year} {set} {insert} {parallel} {variation} {player} #{card_number} {serial}`. Empty parts are skipped, and RC, 1st Bowman, Auto, Relic (unless the insert name already says it) and the grade are appended where they apply. Example: `2023 Topps Finest Red Refractor Shohei Ohtani #12 3/5`.

## Security rules (non-negotiable)
- Row-level security is **enabled on every table**, and every policy is `user_id = auth.uid()`.
- Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (the `sb_publishable_…` key; safe to expose because of RLS) go to the client. Never put the service-role key, eBay secrets or pricing API keys in frontend code or in the repo. Those belong in Supabase Edge Function secrets.
- `.env.local` is git-ignored. In CI, values come from GitHub Actions secrets.
- The GitHub repo can be public (Pages needs that on the free plan), so assume the code is readable by anyone. All collection data stays in Supabase.

## Supabase keep-alive
Free Supabase projects pause after about 7 days of inactivity. `keepalive.yml` prevents that:
- It runs every 3 hours (one write a day wasn't enough: the project paused again on 2026-12-04) and also supports `workflow_dispatch` for manual runs.
- It calls `rpc/keepalive` with the publishable key from repo secrets: a `security definer` function that updates one heartbeat row (`public.keepalive`), a real database write. An anonymous read of `cards` (empty under RLS) did **not** count: the project paused in October 2026 despite those pings.
- About once a week it commits an updated timestamp to `.github/keepalive.txt`. GitHub turns off scheduled workflows in public repos after 60 days without repo activity, and the commit prevents that.
- If the project is paused anyway, the app shows "Can't reach the database" with a link to the dashboard, where **Restore project** brings it back with the data intact.
- Keep-alive commits must not trigger the Pages deploy. Add `paths-ignore` for `.github/keepalive.txt` in `deploy.yml`.

## Connectivity
The app is online-only by design. The PWA caches the app shell for fast loading and home-screen install, but all reads and writes go straight to Supabase. Don't build offline sync.

## UX conventions
- **Look & feel (2026-10-26, my choice: modern and minimalist):** deep dark with an electric lime accent. Colours come only from the `ink` (warm near-black neutrals) and `accent` (lime) scales in `index.css`; don't use Tailwind's `slate`/`sky`/`emerald`. Success states use the accent; red and amber stay for errors and warnings. Surfaces are filled with hairlines, not bordered boxes; buttons are pills; the phone tab bar floats (Collection · Scan · Add · More). Team colours (`teamColors()`, MLB only for now) are the only other colour besides the gold copy count: a thin edge on list rows and a wash behind the card screen.
- **Mobile-first.** Design at 375px width first. Tap targets are at least 44px.
- **Quick-add flow:** "Save & add another" keeps year, set, insert and sport filled in, because cards are usually entered in batches from one set. The cursor returns to the player field.
- Booleans (RC, 1st Bowman, Auto, Relic, Graded) are one-tap toggle chips, not checkboxes buried in the form.
- Grading fields appear only when Graded is on. Money fields sit in a collapsed "Value" section.
- Free-text fields use autocomplete drawn from my existing values. A new value is accepted without friction.
- The Collection screen keeps money out of the way: its summary is cards, players and sets, and the list shows no value or price (most cards have none). Value lives in each card's collapsed Value section until the Phase 3 dashboard. Cards without a photo show no placeholder.
- The list view shows cards on mobile and a sortable table on desktop. Filters cover sport, year, set, insert, parallel, player, team, the boolean flags, graded and serial-numbered.
- Edits are optimistic through TanStack Query, and deletes need a confirmation.

## Current status (updated 2027-01-01)
- **Live app:** https://joeydunn22.github.io/sports-cards/
- **Repo:** https://github.com/joeydunn22/sports-cards (public; GitHub user `joeydunn22`).
- **Supabase project ref:** `algnikifgctzpkwplvtq` (URL `https://algnikifgctzpkwplvtq.supabase.co`).
  - Repo secrets `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are set, and `.env.local` holds the same values locally.
  - Automatic RLS is on for the whole project, and sign-ups are disabled.
- **Tooling on this machine:**
  - Node 24, npm 11 and git.
  - GitHub CLI, logged in with the `workflow` scope. If `gh` isn't on PATH, use `"C:\Program Files\GitHub CLI\gh.exe"`.
  - The Supabase CLI (`npx supabase`) is logged in and linked to the project, and the migration history is in sync, so `npx supabase db push` works. No database password is needed.
  - In my own PowerShell terminal, `npx` is blocked by the execution policy, so I use `npx.cmd`. Claude's terminal is unaffected. Interactive CLI logins have to run in my terminal, not Claude's.
- **Phase 1 is deployed, but saving real cards to Supabase hasn't been tested yet**, because Claude can't log in as me.
  - Ask how my phone test went (add, Save & add another, edit, delete, export, re-import) and fix anything found.
- **Phase 2 (photos + AI card scanning) is built and deployed, but untested with real cards.**
  - Anthropic API: $20 of prepaid credit, auto-reload off (so $20 is the most that can be spent). The key is the `ANTHROPIC_API_KEY` Edge Function secret. My phone is an iPhone 14 (12MP camera).
  - Built: the bottom-tab UI; capture (fronts, then backs, automatic card finding or a chosen grid, pairing, cropping, upload); the inbox; AI reading through the `scan-cards` function; review with AI notes and cost per card; a model choice on More and "Read again" on each card for comparing models.
  - Claude can't sign in, so the function is verified only to reject requests without a login. The first real run may surface API errors; the inbox shows the error text.
  - Next with me: the Phase 1 phone test, then the roughly 20-card AI test (photos with 9, 6 and 4 cards and one card at a time; Sonnet vs others), then tune detection and the prompt.
  - **Triage and checklist lookup (built 2026-10-04, untested with real cards):** after the first reading, `triage.ts` in the function sorts each card into ready, lookup, retake or unidentified. Only "lookup" cards (a specific doubt, with enough read to search by) get one web-search pass (max 3 searches, about 1¢ each); the result goes in `extraction.lookup`. A lookup never repeats. Retakes, unidentified cards and lookups that leave the identity open go to the inbox's "Needs you" section; the inbox warns when many cards land there, since that points to the photos. My instruction: the unsure bucket must not become a dumping ground.
  - Adding or replacing photos on an existing card: built 2026-12-29 (see "Card finder"). My instruction: retakes must stay separate from photo touch-up.
- **Photo touch-up (built 2026-10-26, untested on my phone):** the Edit button on a saved card's photo opens `PhotoEditorPage`, all in the browser, with no AI and no cost.
  - **Straighten:** corners are suggested automatically; I drag them onto the card (a magnifier helps), and the card is flattened upright.
  - **Touch up:** paint over glare and tap Fill. It fills from the surrounding colours, growing slightly past the painted area. It can't recover text or faces under the glare.
  - **Adjust (built 2026-10-26, my request for more editing):** brightness, contrast, warmth and sharpness sliders with a live preview, then Apply.
  - **One-tap Auto fix (2026-10-26, my request; I expect to do this hundreds of times):** the editor opens on the Auto tab: one button runs the same pass as the automatic touch-up (crop, glare, lighting; no re-straightening of `-flat` photos), says what it changed, then "Hold to compare" and Save. Crop, Glare and Light tabs fix by hand what Auto missed; Undo sits next to Save. The old per-tab Auto buttons are gone (the Straighten tab's only re-suggested the same corners, so it looked broken).
  - Save replaces the photo and its thumbnail under a new path and deletes the old files. Only the latest version is kept, my choice.
  - Demo mode (`?demo`) gives the first demo card a sample photo for checking the editor; saving there does nothing.
  - **Automatic touch-up (built 2026-10-26, my request; untested on my phone):** More → Touch up photos.
    - Works through cards whose `photos_checked_at` is null, 8 at a time.
    - Trims the background off and straightens the card, then fills blown-out glare spots along with their soft fade, but only where the area around a spot is plain. White borders, thin white print, hard-edged logos and spots on busy art are left alone.
    - **Reworked 2026-10-26 after my first test made all 3 changed photos worse** (cards cut off): the old finder told card from background by brightness and failed on carpet. `cardEdges.ts` now finds the four long straight colour edges that close a card-shaped rectangle (2.5 × 3.5, ±0.035) with an edge along at least 70% of every side, and takes the largest: in practice the toploader, so the card is never cut. A 1% margin is left round it. Otherwise the photo is left alone.
    - Tuned on my 12 real photos (downloaded read-only to Claude's scratchpad, then deleted): all 12 trimmed to the toploader, none cut, no glare fills (my glare is broad toploader sheen, which filling can't fix). About 0.3 s per photo on a PC.
    - **Tighter crop (2026-10-26):** when the outline is toploader-shaped (≥ 0.728), the card's own edges just inside it are used if they're card-shaped within 0.02 and clear along 85% of every side; otherwise it stays at the toploader. On my photos 2 of 12 tightened, both correctly. Never tightened when the outline is already card-shaped, since a frame printed on the card could pass for its edge.
    - **Lighting (2026-10-26, my idea instead of more glare work):** `photoLight.ts`, applied last in the automatic pass ("Lighting fixed"). Evens out light falling off across the card (a plane fitted to the band round the edge, 70% strength, capped), takes a lamp's cast out of the card's whites (capped gains; a card with no whites isn't tinted), and stretches dim or washed-out photos to a normal range (straight levels, max 1.5×, no midtone curve, so dark cards stay dark). Improved all 12 of my photos on the bench.
    - Each change shows Before | After, with After picked by default. Save marks the whole batch checked, keep-old and unchanged cards included.
    - Streamlined 2026-10-26: starts on opening (no Start button), gets the next batch ready in the background while I review, saves and passes over batches with nothing to review by itself, shows "N of M cards done", and has Save & stop / Save & next. The scan inbox links to it when saved cards are waiting.
  - **Fixed at capture (whole pass since 2026-10-26, my call: take photo editing out of my hands):** `cropCard()` cuts each card with an 8% margin and runs the full automatic pass in the worker pool (up to 3 cards at once): trim and straighten with the same edge finder (else the plain 4% box), glare, lighting. No before/after review; the AI reads the fixed photos. Photos are saved with `-flat` (straightened) and `-auto` (fixed at capture) in the name; a card saved or merged from a scan whose photos are all `-auto` gets `photos_checked_at` at once (`photosDone()`), so it never lands on the touch-up page. That page is now only for photos taken before this. The upload button says "Fixing photos…" for the first half.
- **UX round 1 for bulk entry (built 2026-10-26, my picks from Claude's idea list; untested on my phone):**
  - **Quick review deck** (`/scan/review`, "Quick review N ready cards" on the inbox): ready cards one at a time with photos and every field (AI-flagged fields in amber). Swipe right or Save saves it exactly as the full form would (`reviewValues()`); swipe left or Fix opens the form and comes back; Skip moves on. Cards with a blank required field or already in the collection only offer the form (`quickSaveBlocker()`). Saves run in the background. My call: I still check every field, so there's no "Save all" yet; revisit once real scans show how reliable Ready is.
  - **Feel:** a lime check flash and a haptic tick (Android only) on every save; "N this session" in the Add card toast and the deck; Enter on the last form field closes the keyboard.
  - **Card screen:** tapping a card opens a view-first page (big front/back photos to swipe, full-screen pinch zoom, every filled field, Value collapsed); Edit is a button (form at `/cards/:id/edit`). Previous/next arrows follow the list's current filter and sort.
  - **Collection:** Cards · Sets · Players · Teams views (tap a group to see its cards), one-tap chips (Rookies, 1st Bowmans, Autos, Relics, Numbered, Graded), and saved filters (name them in the filter panel; they're kept on that device).
  - Not picked this round: undo instead of confirm dialogs, a box/location field (cards aren't organised yet), set completion progress, bulk edit.
- **Duplicate detection (built 2026-10-04):** `duplicates.ts`. The form flags a card already in the collection; on save, a plain extra copy or a same serial/cert asks before saving (a plain copy used to be added to the quantity; see "Every copy keeps its own photos"). Graded and numbered copies stay separate rows.
- **Face ID sign-in (built 2026-10-04):** Supabase Auth passkeys (`usePasskeys.ts`); set up from More, used from the login screen. Passkeys are enabled in the dashboard (RP ID `joeydunn22.github.io`, confirmed 2026-10-05). Ask whether setting it up on my iPhone worked.
- **AI spending (built 2026-10-05):** every AI action goes through `useAiApproval` (cost estimate dialog; "Ask before AI runs" can be turned off on More, but a run that could exceed the credit left always asks). The function logs each call's actual cost to `ai_usage`; More shows credit left = the balance I enter from the Console minus logged spend (Anthropic has no balance API, and its cost Admin API isn't open to individual accounts). Settings live in `app_settings` (also `auto_lookup`: automatic checklist searches after reading). Estimates in `costEstimate.ts` start from typical figures and switch to my own averages after 5 runs.
- **Card database / checklist cache (built 2026-10-05, my choice over imported checklists or a paid API):** `checklist_entries`, one row per checklist spot (year + set + insert + card #). A trigger on `cards` keeps it in step with saved cards (trusted, source `collection`); checklist searches that settle a card's identity add `search` rows, never overriding a saved card. Before any checklist web search, the function tries `cache.ts`: if the cache answers every doubt, the card is settled free; otherwise the matching entry goes into the search prompt as a hint. Add card's free fill-in uses it too. More shows its size.
- **Set parallel lists (built 2026-10-25, untested with real data):** `set_parallels`, one row per year + set + insert + parallel with its print run, so a print run names the parallel (2011 Bowman Chrome Draft /5 = Red Refractor). Learned from saved cards (trigger), fetched by AI once per set (`parallel_fetches`; batch from the Sets page's "Get sets ready", or right away from the form's "Look up parallels" button), or added/imported by hand on the Sets page (`manual`, never overwritten). Scans settle an unsure parallel from it for free before triage; a checklist search also brings back the list when the set has none. The form fills the parallel or print run, offers the 1/1 choices, and warns on a mismatch. The Sets page (from More) replaced the "Card database" count and shows both parallels and checklist spots per set.
- **Baseball Cardpedia (built 2026-10-25, untested with real cards; my collection is mostly baseball, mostly 2010 on):** baseballcardpedia.com is a free wiki with an open MediaWiki API (TCDB, Beckett, Topps and Panini block server requests). `cardpedia.ts` matches a set to a page ("Topps Finest" → "2024 Finest", "Bowman Chrome Draft" → the Bowman Draft page's Chrome rows) and parses its odds table (every parallel with its print run, by insert) and checklist, with no AI and no cost. Rows go in `set_parallels` / `checklist_entries` as source `cardpedia` (replacing AI-searched parallels; saved cards and hand entries win), and `cardpedia_imports` records the page used per set. It runs automatically for baseball sets the first time a card from them is read in a scan (before triage, so a print run settles the parallel for free), when a baseball set is entered in the form, and first in "Get sets ready" (paid AI only for sets it doesn't have). The set page shows the source page and can point a set at another page. Both tables now load one set at a time (`set_key` / `player_key` columns, `known_sets` view for counts), since full checklists pass Supabase's 1,000-row cap. Verified from Supabase's servers: 2024 Topps reads 215 parallels and 3,572 cards in about 0.6 s.
- **Manual entry, reworked (built 2026-10-25, untested on my phone):** Add card runs set first (Year, Set, Sport, with a status line saying what the card database knows about the set, or that Cardpedia couldn't be reached), then Card (Player, Card #, Insert, Team), then Version.
  - After Save & add another the set folds to one line ("Change" opens it).
  - Card # fills from the set's checklist once Player is in (loose name match, the checklist's spelling, Insert/RC/Auto from the checklist); several cards of the player show as chips.
  - The set's rainbow shows as chips under Parallel (a tap fills parallel + print run; a typed print run highlights its parallel).
  - Voice box at the top ("Say or type the card"): the browser's speech recognition where available, otherwise the keyboard's dictation key; `spokenCard.ts` parses the sentence for free against the set's checklist and rainbow (my choice over AI parsing).
  - Leaving Player, Year, Set or Card # still fills blanks from my collection (`autofill.ts`).
  - Found while building it: the form's Cardpedia lookup had never run for my 2011 Bowman Chrome card (failures were silent; now shown), and the 2010–2011 Bowman Chrome odds tables parsed badly ("Red Refractor*", "Base Set Refractor", Prospects as a parallel). The parser is fixed and deployed.

- **Review and team names (built 2026-10-26, from my first photo upload):**
  - The rainbow picker under Parallel shows only the parallels numbered like the card (the print run typed, or the unnumbered ones when a scan found no serial); the rest, Base included, sit behind "All". Base stays once a parallel is picked, to undo it.
  - `teams.ts` standardizes team names: a table of MLB/NFL/NBA/NHL franchises with the name each used by card year ("Indians" on a 2015 card is Cleveland Indians, "Expos" stays Montreal Expos), sport-aware for shared nicknames, then my own longer names ("Buckeyes" → "Ohio State Buckeyes"); unknown teams pass through. A card with several teams ("Reds / Cubs") becomes `Multiple Teams`. Applied to the AI's reading on review, every form fill-in (checklist, collection, voice) and Team on blur. More shows a "Team names" panel (only when needed) to fix saved cards in one tap.

- **Scan accuracy (built 2026-12-28, my request after the AI misidentified cards; untested with real cards).** My instruction: scanning must work with everyday photos; I won't wait for ideal ones. Where this differs from the older notes above, this wins.
  - **Every reading is checked** (`verify.ts`), however sure the AI was: card number against player, insert, and parallel, using the set's checklist and parallel list. Only a Cardpedia checklist counts as whole; saved cards and searches are partial, so a card missing from them proves nothing. A mismatch gets a second look, and one that remains goes to "Needs you" with the reason (an unlisted parallel only gets an amber note).
  - **Second look** (the old checklist search, still at most one per card): the AI rereads the photos with the mismatch and a shortlist of up to 12 likely cards, and searches the web only if that doesn't settle it. It now also covers cards unsure of both set and number, a guessed year or set no checklist confirms, and poor photos where the player is readable. Neighboring years' checklists are fetched for free when the year or set doesn't fit.
  - The database no longer settles a set or year just because it knows only one card with that player and number.
  - **The AI reads unedited photos** (`-raw`, up to 2240px, `front_raw_path`/`back_raw_path` on `card_scans`), since touching up shifts the colors that tell parallels apart. They're deleted once the card is reviewed; the touched-up photos are the ones kept.
  - **`scan_readings`** keeps the AI's full answer next to what I saved, one row per reviewed scan. More → AI accuracy shows, per model, how many cards needed no correction and what gets corrected most.
  - Sonnet 5.6 is the default; Opus 5.6 and the 5.5 models can be picked on More or per card with "Read again".

- **Slabs and named relics (2026-12-29, my request after a CGC Authentic Trout "Patches" card was questioned):** the prompt takes a grading company's label as the best source, "Authentic" included. A doubted Relic is settled as yes when the set, insert or parallel says patch, relic, jersey and so on (`relicByName()` in `extraction.ts`); manufactured and commemorative patches keep the doubt.

- **Grading read from the slab (built 2026-12-30, my request):** the scan returns `is_graded`, `grade_company`, `grade` and `cert_number` as fields of their own (before, they only showed up in the AI's notes), so review opens with Graded on and them filled in; the quick review deck shows them too. The form's "Cert / auth #" field appears once Graded is on, and takes letters and dashes. A doubt about them is only flagged on the field: it never costs a search or sends a card to "Needs you". Nothing is looked up online by cert number (my decision, 2026-12-28).

- **The slab's label leads (built 2026-12-30, my request after a PSA label reading "BOWMAN CHROME M/B" came back as "Mojo Refractor"):** the AI first copies the label word for word (`slab_label`), then fills the fields from it. A parallel the label names is never disputed by the set's parallel list; one it doesn't name gets an amber note with the label's wording (`slabLabel.ts`, tested), unless the print run settled it.
  - My rule: on a graded card, never go against what the label says. A label with "M/B" and no other finish means set `Bowman Chrome`, parallel `Mega Box Refractor`. `Mojo Refractor` is a real parallel too: on a slab only when the label says so, on an ungraded card when the pattern looks like it, marked to check. Mega Box print runs aren't compared with the regular set's.

- **CardSight as a second identifier (built 2026-12-28, my request; untested with real cards).** cardsight.ai matches the card's picture against its own catalog while Claude reads what's printed; `cardsight.ts` in the function compares the two.
  - On only while the `CARDSIGHT_API_KEY` Edge Function secret exists; without it nothing is sent there. Free plan: 750 cards a month, hard cap. Over the cap, or if it fails, cards go on with Claude alone and the review page says so.
  - It's told the sport (their docs: much better that way): from the stack while the AI reads, or for a Mixed upload from the AI's reading, at `poll` (2026-12-30, after it recognized 1 of my 3 cards sent without a sport). The unedited photo goes first; without a match of at least Medium, the photo cut to the card is tried too, so a card can use 2 of the 750 checks. A card read again keeps an answer that agreed or differed, and is asked again otherwise. `poll` compares. Same card: Claude's doubts about player, year, set and number are settled, saving a second look. Different card: second look with CardSight's candidates; still different goes to "Needs you" with both answers, unless the second look confirmed those fields from a source (then an amber note).
  - **Their terms (read 2026-12-28):** uploaded photos may be used to train their AI, no opt-out found. Their data may only be kept short-term, and never used to build a card database, as ground truth, or to benchmark recognition. So its answer is dropped at review, never goes in `scan_readings` or `checklist_entries` (a second look given its hints is learned from only with a web source), and isn't scored on the AI accuracy panel. Keep it that way.

- **TEMPORARY CardSight log (2026-12-30, my request; remove it after):** `cardsight_log` records how each CardSight request went (matched, set_only, not_identified, no_card, failed with the status and error), never what it said about the card. Once the cause is known, remove the code marked TEMPORARY in `cardsight.ts` and `index.ts`, drop the table in a new migration, and delete this note.
- **What's in the stack (built 2026-12-28, my request).** Scanning opens with one-tap sport buttons (MLB, NBA, NFL, NHL, Soccer, any other sport I own, Mixed) and an optional year and set; shown again on the Check step. The sport is remembered on the device, year and set are not. Stored as `card_scans.stack`; `stack.ts` in the function gives it to Claude as a strong starting point (the printed card still wins) for both looks, and narrows CardSight to that sport. The review form starts from it when the AI read nothing.
- **Forgiving search (built 2026-12-28, my request):** `cardSearch.ts`. Accents and punctuation are ignored. A typed word that no card contains is matched as a typo (one slip in 4–7 letters, two in 8+; never in a word with a digit), and the list says "No exact match. Showing the closest." A word that some card does contain gets no near misses. While searching, the sort is "Best match" (whole word, then start of a word, then inside one); another sort can be picked for that search, and the usual sort returns when it's cleared.

- **Card finder and card-only photos (built 2026-12-29, my request; tested on 4 of my photos, not yet on my phone).** Where this differs from the older notes above, this wins.
  - **No more grids.** Any number of cards, in any layout, is outlined where it lies (`cardFinder.ts`): it learns what the background looks like, takes whatever stands out as one card with its holder, then looks for the card's own edges inside. On the capture screen I tap a missed card to add it, tap an outline to drag its corners or delete it. On my 4 test photos (26 card images, carpet, toploaders, slabs, magnetic cases) every card was found with no false ones.
  - **Saved photos keep the holder (changed 2026-12-30, my call: sleeve, toploader or magnetic case in the picture is fine; never cut into the card).** Cutting to the card's own edges took a frame printed on a card for its edge (2023 Topps Heritage Corbin Carroll). `Outline.keep` is what's saved: the card, its holder and the rough shape found, plus 3% room; `quad` (the card's own edges) is only for pairing and for measuring light and glare. Corners I set by hand are cut exactly there. Checked on my 8 photos: no card cut. Known limit: a slab outlined without its label can still lose the label.
  - **Inbox cards from before that** get their photos made again from the `-raw` copies, by themselves while the inbox is open (`useRecutScans`, `WHOLE_SINCE`; `-whole` in the photo's name).
  - **Those photos are straightened too (2027-01-01, after I spotted a crooked Kris Bryant front):** photos made again from the `-raw` copies skipped the straightening every normal upload gets. `squareUp()` now does it; `-square` in the name means done. Photos made before that are straightened by themselves while Collection or the inbox is open (`useStraightenPhotos`), old files kept. When checking photos, check that the card stands straight, not only that it's whole.
  - **A photo cut off at upload can't be repaired from its own copy (2027-01-01, Miguel Rojas front):** the `-raw` copy is cut too. A card in the inbox has Retake on each photo (`/scan/:id/photo/:side/new`, `NewScanPhotoPage`), for a new shot or the original: in a photo of a whole stack I tap the card (`NewPhoto`, shared with saved cards). The AI's reading stays. When one side of a pair shows more of a holder than the other, both photos keep it (`extend` in `photoMatch.ts`).
  - **The next card's holder in the picture (2027-01-02, Tarik Skubal front):** where two holders lie close, an outline could run on into the next one. `endAtGap()` cuts it off where the table shows between them. Every upload that still leans 2.5° or more is straightened once more (`LEANS`). My instruction: don't tighten the rule for the others. On my 8 photos only 3 of 66 outlines changed, and no card was cut.
  - **Hugging the toploader, by hand (2027-01-02, Skubal again):** finding the toploader's own edges automatically was tried on my 8 photos and cut into other cards, so the automatic crop keeps its room. On the Retake / Add photo screen, "Fit the corners close up" shows one card large; the photo is cut exactly at the corners I drag (`closeUp()`, `NewPhoto`).
  - **Glare, my decisions:** photos stay true to the card, so no AI repainting and no automatic glare fill (the Glare tab stays, by hand). No second shot. Toploaders stay. Glare that is pure white is unrecoverable: the photo gets `-glare` in its name and shows only under the "Needs better photo" filter in the filter panel, never on the main screen.
  - Haze removal was tried on my photos and made no visible difference, so it isn't in. Outside glare removers looked at 2026-12-29: the good ones (e.g. Dereflection-Any-Image) need a graphics-card server and invent what's under the glare.
  - **Retake / Add photo:** Retake in the photo editor and "Add back photo" on the card screen (`NewPhotoPage`); the card's details are untouched.
  - **Saved photos come round once more** on More → Touch up photos (`CARD_FINDER_SINCE` in `useTouchUpBatch.ts`), with before/after review. Photos already cut to the card or its holder only get the lighting fixed.
  - Known limits: cards that touch may need their outlines fixed by hand.
  - Never commit my card photos: the repo is public.

- **Updates by themselves (built 2026-12-29, my request):** the app checks `version.json` on opening, on coming back to it and every 5 minutes, and reloads onto a new version without the Update button (`useAutoUpdate.ts`, `autoUpdate.ts`). Only on Collection and the scan inbox, and never while something is saving, a dialog is open or I'm typing; anywhere else it waits. One reload per version, so a failed update can't loop; the Update button is the backup.

- **Bulk photo upload (built 2026-12-30, my request; not yet tried on my phone):** Scan → "Upload many photos at once" (`/scan/bulk`). I shoot with the normal camera app and pick everything afterwards.
  - Photos are sorted by the time inside each one (`photoTime.ts`), then paired: front, back, front, back, or all fronts then all backs (guessed from the card counts, can be switched), or fronts only. A pair with different counts has to be fixed before uploading; a stray photo is removed and the rest pair up again.
  - **Pairing whichever way the phone was held (2026-12-30, my request after two of my pairs came in a quarter turn apart):** a phone held flat misjudges which way is up, so one photo of a pair may be shown sideways. `matchBacks()` lays the backs photo over the fronts in all four turns and takes the one where the cards, the table's grain and the phone's own turn agree; a close call says so and offers the other way. The photo with small print is taken as the backs (`backsAreSecond()`), whichever was shot first, a stray shot stays on its own, and a card missed in one photo is outlined from the other. Tested on my 8 photos (33 cards): all pairs right. The number on each back is its front's, also after a swap. Each pair says which photos it is and how it was turned, so a screenshot shows what went wrong. Scan → Photograph cards pairs the same way.
  - **Backs are saved the right way up (2026-12-30, my request):** `uprightTurns()` turns each card by the direction its print runs (`printRun.ts`), so a back printed across is saved lying down and readable; it assumes cards are flipped like a page. A slab stands with its label up when its outline shows it's a slab; otherwise it's turned so the card reads. The arrow by each card on the check screen turns a back by hand. Tested on my 8 photos: all 33 backs readable.
  - **Saved backs from before that** come round once more on More → Touch up photos (`UPRIGHT_SINCE` in `photos.ts`, `savedBackTurn()`), with before/after and a Turn button. Photos already touched up are only turned there.
  - One photo is open at a time and each pair is uploaded before the next is cut, so an iPhone doesn't run out of memory. A failed upload carries on where it stopped. Photos of finished pairs are remembered on the device and left out when picked again.
  - One sport per upload (or Mixed).

- **1st Bowmans apart from rookies (built 2026-12-30, my request):** `is_first_bowman` next to `is_rookie`, shown as "1st Bowman". The Rookies and 1st Bowmans filters work alone, or together show cards with either one; every other flag must fit as well (`EITHER` in `collection.ts`).
  - The scan reads the "1st Bowman" logo or slab label. A BP/BCP/BD number alone doesn't make a card a 1st Bowman.
  - Rookies by age: from 2006 on a card needs an RC logo or printed rookie wording; older cards usually have none, so the AI goes by the player's recognized rookie cards and marks RC as a guess to check.
  - The set checklists don't know about 1st Bowmans; Add card fills the flag only from another saved copy of the same card.

- **Swipe between front and back (built 2026-12-30, my request):** `CardPhotos.tsx` is the one photo viewer for the card screen, edit, inbox review and quick review; `Lightbox.tsx` is its full screen.
  - Phone: one photo at a time, swipe or tap Front | Back. Computer: arrows, arrow keys, or dragging in full screen; review and edit show both sides at once where there's room.
  - Quick review: a swipe on the photos only flips them; save/fix swipes start on the details below. Arrow keys there still save/fix, except in full screen, where they flip.

- **Short prints (built 2026-12-30, my request):** unnumbered image variations go in their own `variation` field, never in Insert or Parallel. "Variation / SP" is a filter, and the CSV has the column.
  - **Codes:** Topps and Bowman print a code at the end of the legal text on the back ("CODE#CMP104426"); variations usually have a different one. The AI reads it (`back_code`, ? for unclear digits) and `backCode.ts` in the function looks it up in the set's list, read from Rorz Cards (rorzcards.com, CC BY 4.0: keep the credit link on the review page) into `back_code_pages`, again after 30 days. Baseball from 2012 on.
  - A code one digit off counts as the regular card, or asks me to check; it never makes a card a variation by itself. An unreadable or unlisted code says "Not checked for a short print".
  - **Other brands:** the AI only leaves a hint when the photo looks unusual (`variation_hint`), shown as an amber note under Variation; it never fills the field.

- **Set checklists that stopped loading (2026-12-31): Cardpedia switched off its page list.** From Dec 28 every new set came back "not found", because a reply without a page list was read as an empty one and never tried again.
  - Now a bad reply counts as failed, with what the site sent kept in `cardpedia_imports.error`. Failed sets are retried after 10 minutes, "not found" ones after 14 days (`retryDue()`, twins in `cardpedia.ts` and `setIndex.ts`). The inbox says when checklists aren't loading, with Try again (`SetListTrouble.tsx`).
  - Claude's cloud session can't reach the site (connections are dropped), so the error text is where to look.
  - **My decision (2026-12-31): open pages by name instead** (`pageNames()`: at most a few likely names per set, one page at a time). If they refuse that too (`isRefusal()`), every automatic lookup stops until I tap Try again and it works; then bring me options, don't work around it. A set whose page has another name can be looked for again there with one tap ("Look again"), or pointed at its page by hand. Confirmed working 2026-12-31: 15 of the 16 sets loaded.
  - Cardpedia's tags after a name (RD, FS, AS, CC, LL…) are dropped from checklist names (`NAME_TAGS`); Jr., II and TC (team cards) stay.
- **Review sheet (built 2026-12-31, my pick; untested on my phone):** `/scan/sheet` shows a dozen clean cards at once: untick what looks off, save the rest. Clean (`isClean()` in `rapidReview.ts`) means nothing flagged on any field, no required field blank, and no numbered card without a parallel. Only cards on screen are ever saved. A second copy in the same batch waits for the quick review. More → AI accuracy shows how often clean cards were right.
- **Answers in the quick review (built 2026-12-31, my pick; untested on my phone):** flagged fields are settled in place (`DeckReadout.tsx`): the parallel from the set's list with one tap, flags as chips, the rest by typing. Blank required fields too. Answers carry over to the full form.
- **Values, starting free (built 2026-12-31, my pick; untested on my phone):** "Check sold prices on eBay" in a card's Value section opens eBay's sold listings for that exact card (`soldSearch.ts`; a wider search for when there are none), and I type what it's worth, per copy. More → Value has the total, by sport, top cards, and what isn't valued yet with graded, autos and low-numbered first. A trigger on `cards` writes every new amount to `price_history`. SportsCardsPro has an API for subscribers; its price and terms weren't confirmed.
- **Backup and photo storage (built 2026-12-31, my pick; untested on my phone):** More → Back up everything saves ZIPs of `cards.csv` plus every saved card's photos (named with the card's id), 50 MB a part, through the share sheet on a phone. Photos can't be imported back yet. "Photo storage" shows the space used and the old photos nothing uses, and deletes them only after I've looked and confirmed; files from the last 24 hours are never listed. Most leftovers came from `useRecutScans`, which keeps the old files on purpose.

- **Photo check at the table (built 2027-01-01, my pick; untested with my real photos):** `sharpness.ts` looks at every card when a photo is opened: blurry (how steep the sharpest edges are) or strong glare. The card's number turns amber and a line says which cards to take again; it never blocks the upload. Thresholds (`BLURRY_BELOW`, `GLARED`) were set on made-up cards, for clear cases only; adjust them to my real photos.
- **Reading with the app closed (built 2027-01-01, my pick; not yet seen working with real cards):** after cards are sent, `scan-cards` calls itself (`watch`, `watch.ts`): every 45 seconds it collects what's ready and sends second looks, until nothing is out.
  - It runs as me, so it ends with my sign-in, after about an hour; the app still polls while open and carries on from there. No service key. Supabase allows a function 30 calls to itself a minute, and 150 seconds a call.
  - The app and the background check can't collect the same batch twice: the first to mark it does (`claimBatch()`, kept in `card_scans.error` while a card is out).
- **Sell helper (built 2027-01-01, my pick; untested on my phone):** the Sell section on the card screen (`features/sell/`): an eBay title of at most 80 characters (`ebayTitle()`) and a description to copy, the photos as JPEGs for the share sheet, sold prices, and Mark sold. Selling one of several copies splits it into a row of its own without photos: two rows must never share photo files, since deleting one deletes them.
- **Every copy keeps its own photos (built 2027-01-01, my request; untested on my phone):** each physical copy is its own `cards` row, so each can go on eBay with its own pictures. Saving a second copy never drops its photos or raises a quantity.
  - **My decision:** the collection doesn't list a card twice. It's one entry with a gold square showing how many I have (`CountBadge`, the `gold` color is only for this). The card screen shows Copy 1, Copy 2… with their photos; Edit, Value and Sell there are for the copy on screen.
  - Only plain copies are grouped (`copies.ts`). Graded, serial-numbered and sold cards always stand alone, and so do rows that differ in auto, relic or print run.
  - The Quantity field still works for cards typed in without photos.
- **Many cards from one sentence (built 2027-01-01, my request; untested with real cards):** Add card → Add many cards (`/cards/describe`), one description per line: "2021 Topps MLB complete set", "2025 Yankees team set", "2014 Bowman Chrome Todd Frazier rainbow".
  - **My instruction: what it understood is always checked by me.** Three steps, and nothing is saved before the last: what it understood (every part can be changed, guesses and gaps in amber), the list of cards to tick, a last look. Undo afterwards, and "Change the cards" later. Undo and unticking only ever remove cards without a photo that aren't sold.
  - **My decisions:** a team set asks which products each time; a rainbow starts with nothing ticked; a complete or team set is one entry in the collection with its photo progress (search and filters still find every card, totals count them); a rainbow's cards are ordinary entries.
  - **Photos pair off:** a scan fills in the described card instead of adding another ("Fills in a card you described", with "It's another copy"). This goes for any photoless card, ones typed in by hand too. "Topps" and "Topps Series 1" count as one product. Another parallel of the same card is offered, never picked silently. Money and dates already entered stay.
  - **Limits:** complete and team sets need a Cardpedia checklist, so baseball only; without one it says so and adds nothing. Topps' boxed team sets have their own numbering and no free checklist.
  - **Who played where** comes from MLB's public stats API, straight from the browser, because checklists hardly ever know teams. Its notice (gdx.mlb.com/components/copyright.txt) allows individual, non-commercial, non-bulk use: one team per request, never a whole league. Players who came from another club around the card's year are under "Check these". A prospect who wasn't on the big league roster isn't found.
  - Described cards without a photo don't change the checklist or parallel lists, and deleting a saved card hands its spot back to Cardpedia (triggers in `20270101064147_described_cards.sql`).
- **Opened sets and the phone's swipes (built 2027-01-01, after I got stuck in a set and a swipe opened an old card):** tapping a set, player, team or described set opens it as a step of its own in the browser history (`OpenList` in `CollectionPage.tsx`, router state), not as a filter. Its header, the back swipe and the Collection tab all lead out, and each opened list has its own filters.
  - Back links and saves go back in history instead of opening the list again on top (`useGoBack`, `BackLink`, `lib/trail.ts`). Use them for any new "back"; pushing leaves old cards in the swipe history.
  - Swiping right to left is the iPhone's own "forward": it can still reopen the page just left, until something else is opened. An app can't switch that off reliably.
- **On hold (2027-01-01, my decision):** card locations (a label per scanned stack) and a binder view (a photo grid of the collection). Don't build them until I ask.

## Roadmap
- **Phase 0: Setup (done).** Git repo, Vite scaffold, Tailwind, oxlint, Supabase project plus the first migration with RLS, email + password login (account created in the dashboard, sign-ups disabled), the GitHub Pages deploy workflow, and the Supabase keep-alive workflow.
- **Phase 1: MVP (built and deployed; waiting on my phone testing).** Card CRUD, quick-add form, list with search/sort/filter, CSV export and import (export doubles as a backup), PWA install, and a collection summary (cards, players, sets).
- **Phase 2: Photos and AI card scanning (in progress).** Typing in about 1,000 cards by hand doesn't scale, so photos become the main way cards get in.
  - **Storage:** a private Supabase Storage bucket. Front and back images per card, compressed on the client to WebP (max about 1600px, about 150 KB) with a thumbnail. Photos are taken with the phone camera via `<input capture>`. Add `front_image_path` and `back_image_path` columns through a migration.
  - **Capture:** photograph several cards per shot, fronts first and then backs. Assume every card is in a penny sleeve plus a toploader, which makes glare the main risk. Cut each card out of the full-resolution photo before sending it to the model, because the model scales any image down to a 2576px long edge. Backs come out in mirror order when cards are flipped.
  - **Extraction:** a Supabase Edge Function sends each card's front and back to Claude Sonnet 5.5 through the Batch API (half price), with the card identity rules and my existing set, insert and parallel names.
    - Each field comes back marked as read from the card or inferred, for example a year recognized from the card design.
    - Checklist web search runs only when the model is unsure.
    - When glare hides a field, the model says so and asks for a retake rather than guessing.
  - **Review:** results land in an inbox of draft cards. I confirm or fix each one, and nothing is saved until I confirm it.
  - **Budget:** about $10–15 for the whole collection.
  - **Test before scanning the collection:** about 20 tricky cards in toploaders, shot 9, 6 and 4 per photo and one at a time, each run with and without search. Compare errors and cost to choose the layout. I'm happy to iterate.
- **Phase 3: Valuation (started: Value page, eBay sold links and `price_history` are built).** Next, evaluate a pricing source (SportsCardsPro/PriceCharting API is the leading candidate; eBay sold-comps data is restricted). Calls go through a Supabase Edge Function, and value history goes in the `price_history` table.
- **Phase 4: eBay listing.** Connect eBay through OAuth via an Edge Function, using the eBay Sell Inventory API. Create a listing from a card, prefilling the title from the card's fields and attaching its photos. Track the listing status on the card (add status columns at that point).
- **Later ideas:** importing a backup's photos again (Claude's pick for the next round), tracking fields (storage location, tags, notes, want list), bulk edit, a collection view of existing duplicates.

## Working conventions for Claude
- Stay inside this project folder. Sibling folders, such as other projects in the same parent directory, are unrelated: don't read, search or edit them.
- The schema changes only through new files in `supabase/migrations/`. Never edit an applied migration. Regenerate types after every schema change.
- Keep components small. Data access goes in `hooks/`, never directly in components.
- File names in one folder must differ by more than letter case (e.g. not `cardForm.ts` next to `CardForm.tsx`): Windows treats them as the same file. Pure logic uses descriptive names like `cardSchema.ts`.
- Pure logic (validation, filtering, CSV, titles) lives in plain `.ts` modules with unit tests; components stay thin.
- Don't add libraries beyond the stack above, or install new software on my machine, without asking.
- Code work that builds toward the roadmap never needs my sign-off. Build it, and I'll ask for changes as I review.
- Each phase ends with: `npm run build` and `npm run test` passing, a manual check on a phone-sized viewport, and a check that RLS blocks access without a session.
- Commit and push to `main` (which deploys) as work completes; no need to ask. Ask only for important or hard-to-reverse actions: destructive data changes, schema changes that drop data, new services or accounts, installing software.
