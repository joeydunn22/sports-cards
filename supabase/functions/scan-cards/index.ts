// Reads scanned cards with Claude, in batches (half price, results within minutes to hours).
//   POST { action: "submit", model?, ids? } sends the user's pending scans as one Message Batch.
//   POST { action: "poll" } collects finished results into card_scans.extraction. Cards whose reading
//     doesn't fit its set's checklist (verify.ts) or is in doubt (triage.ts) go out again, once, for a second
//     look with a shortlist of likely cards and web search.
//   POST { action: "watch", step } is the function calling itself to poll while the app is closed (watch.ts).
//   With a CARDSIGHT_API_KEY secret, submit also has CardSight identify each front photo in the background,
//     and poll compares its answer with Claude's (see cardsight.ts). Without the key, nothing is sent there.
//   POST { action: "lookup", ids } runs that checklist pass on reviewed-ready cards on request.
//   POST { action: "parallels", sets: [{ year, set_name }], now?, model? } fetches each set's parallel list
//     (public.set_parallels): right away when `now` (the card form waits for it), otherwise as a batch.
//   POST { action: "poll_parallels" } collects finished parallel-list batches.
//   POST { action: "cardpedia", sets: [{ year, set_name, page? }], again? } reads each baseball set's page on
//     Baseball Cardpedia (free, no AI) into its parallel list and checklist (see cardpedia.ts).
// A print run read off a card, checked against its set's parallel list, can settle the parallel for free.
// Baseball sets get their Cardpedia page the first time a card from them is read, before that check.
// The code on the back of Topps and Bowman baseball cards tells short prints apart (see backCode.ts); each set's
// list of codes is read from Rorz Cards (free) the first time a card from it is read.
// Every call's actual cost goes in public.ai_usage, which the app subtracts from the credit balance.
// Runs as the signed-in user, so row-level security applies to every query.
import Anthropic from 'npm:@anthropic-ai/sdk'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import {
  EXTRACTION_SCHEMA,
  FIELDS,
  LOOKUP_MAX_SEARCHES,
  lookupInstructions,
  parallelsInstructions,
  RECORD_CARD_TOOL,
  RECORD_PARALLELS_TOOL,
  systemPrompt,
  type KnownNames,
} from './prompt.ts'
import { cacheHint, entryFromSearch, findSpot, resolveFromCache, type Entry } from './cache.ts'
import { checkBackCode, CODE_LOOKUP, codeSlugs, parseCodePage, type BackCode, type BackResult, type CodePage } from './backCode.ts'
import {
  httpError,
  isRefusal,
  matchPage,
  pageNames,
  parseSetPage,
  readPage,
  retryDue,
  withCollectorInserts,
  type PageMatch,
} from './cardpedia.ts'
import { hasList, rainbowHint, rowsFromSearch, settleParallel, type Rainbow, type RainbowNote } from './rainbow.ts'
import { checkLabel } from './slabLabel.ts'
import { asConflict, cardSightHint, compare, gaveHint, identify, needsAnotherPhoto, SPACING_MS, surer, withCardSight, type CardSight } from './cardsight.ts'
import { usageDollars } from './pricing.ts'
import { asStack, cardSightSegment, stackHint } from './stack.ts'
import { triage } from './triage.ts'
import { asStep, claimMark, nextWatch, unclaimed, WATCH_WAIT_MS } from './watch.ts'
import { openConflict, secondLookHint, verify, type Check } from './verify.ts'

const MODELS = [
  'claude-sonnet-5-6',
  'claude-opus-5-6',
  'claude-sonnet-5-5',
  'claude-opus-5-5',
  'claude-haiku-4-5',
] as const
type Model = (typeof MODELS)[number]
const DEFAULT_MODEL: Model = 'claude-sonnet-5-6'
const isModel = (value: unknown): value is Model => MODELS.includes(value as Model)

/** Batches can take up to 24 hours, so photo links must outlive that. */
const PHOTO_URL_SECONDS = 3 * 24 * 3600
const MAX_KNOWN_NAMES = 300
/** A lookup that was claimed but never sent (the function died mid-way) is released after this long. */
const STUCK_LOOKUP_MS = 10 * 60_000

type Scan = {
  id: string
  front_image_path: string
  back_image_path: string | null
  /** The unedited, higher-resolution cuts for the AI. Null on scans from before they were kept. */
  front_raw_path: string | null
  back_raw_path: string | null
  /** What the collector said about the stack it came in (stack.ts). */
  stack: unknown
}
const SCAN_COLUMNS = 'front_image_path, back_image_path, front_raw_path, back_raw_path, stack'
type Reading = Record<string, unknown> & {
  model?: string
  uncertain_fields?: string[]
  inferred_fields?: string[]
  check?: Check | null
  cardsight?: CardSight
  /** The code on the back against its set's list: a short print or not (backCode.ts). */
  back?: BackResult | null
}
type ScanWithReading = Scan & { extraction: Reading }
type UsageRow = {
  kind: 'read' | 'lookup' | 'parallels'
  model: string
  searches: number
  input_tokens: number
  output_tokens: number
  dollars: number
}

function usageRow(kind: UsageRow['kind'], message: Anthropic.Messages.Message, batch: boolean): UsageRow {
  const u = message.usage
  return {
    kind,
    model: message.model,
    searches: u.server_tool_use?.web_search_requests ?? 0,
    input_tokens: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
    output_tokens: u.output_tokens,
    dollars: usageDollars(message.model, u, { batch }),
  }
}

async function logUsage(supabase: SupabaseClient, rows: UsageRow[]) {
  if (rows.length === 0) return
  const { error } = await supabase.from('ai_usage').insert(rows)
  // The work itself succeeded; a missing log line only makes the balance estimate a bit optimistic.
  if (error) console.error('ai_usage insert failed', error)
}

/** Supabase caps a response at 1,000 rows, so larger reads come in pages. */
const PAGE_SIZE = 1000

async function allPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
): Promise<T[]> {
  const all: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1)
    if (error) throw error
    all.push(...((data ?? []) as T[]))
    if ((data?.length ?? 0) < PAGE_SIZE) return all
  }
}

/** Same as the database's checklist_norm(): only letters and digits count, in any case. */
const dbNorm = (value: unknown) => (typeof value === 'string' ? value.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() : '')
/** The database's set_key(year, set_name). */
const setKey = (s: Record<string, unknown>) => `${dbNorm(s.year)}|${dbNorm(s.set_name)}`
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

const ENTRY_COLUMNS = 'year, set_name, insert_name, card_number, player, team, sport, is_rookie, source, source_url'
const RAINBOW_COLUMNS = 'year, set_name, insert_name, parallel, print_run, source, source_url'

/**
 * The card database (public.checklist_entries and public.set_parallels) for the cards in hand: a full
 * checklist is too big to load whole, so each reading's set is loaded once, along with its player's
 * spots in any set (the checklist cache can match a card by player and number when the set is unsure).
 */
function cardDatabase(supabase: SupabaseClient) {
  const sets = new Map<string, Promise<{ spots: Entry[]; parallels: Rainbow[] }>>()
  const players = new Map<string, Promise<Entry[]>>()

  const forSet = (reading: Reading) => {
    const key = setKey(reading)
    if (key.startsWith('|') || key.endsWith('|')) return Promise.resolve({ spots: [], parallels: [] })
    let found = sets.get(key)
    if (!found) {
      found = Promise.all([
        allPages<Entry>((from, to) =>
          supabase.from('checklist_entries').select(ENTRY_COLUMNS).eq('set_key', key).order('id').range(from, to),
        ),
        allPages<Rainbow>((from, to) =>
          supabase.from('set_parallels').select(RAINBOW_COLUMNS).eq('set_key', key).order('id').range(from, to),
        ),
      ]).then(([spots, parallels]) => ({ spots, parallels }))
      sets.set(key, found)
    }
    return found
  }

  const forPlayer = (reading: Reading) => {
    const key = dbNorm(reading.player)
    if (!key) return Promise.resolve([])
    let found = players.get(key)
    if (!found) {
      found = allPages<Entry>((from, to) =>
        supabase.from('checklist_entries').select(ENTRY_COLUMNS).eq('player_key', key).order('id').range(from, to),
      )
      players.set(key, found)
    }
    return found
  }

  return {
    /** Checklist spots this reading could be: its set's, and its player's anywhere. */
    async spots(reading: Reading): Promise<Entry[]> {
      const [{ spots }, mine] = await Promise.all([forSet(reading), forPlayer(reading)])
      const unique = new Map<string, Entry>()
      for (const e of [...spots, ...mine]) unique.set(`${setKey(e)}|${dbNorm(e.insert_name)}|${dbNorm(e.card_number)}`, e)
      return [...unique.values()]
    },
    /** The parallel list of the reading's set (every insert). */
    async parallels(reading: Reading): Promise<Rainbow[]> {
      return (await forSet(reading)).parallels
    },
    /** Drops what was loaded for a set (and every player) after new entries were stored. */
    forget(set: SetRef) {
      sets.delete(setKey(set))
      players.clear()
    },
  }
}
type CardDatabase = ReturnType<typeof cardDatabase>

/** Remembers checklist searches that settled a card. A spot already known (e.g. from a saved card) wins. */
async function rememberSearches(supabase: SupabaseClient, entries: Entry[]) {
  if (entries.length === 0) return
  const { error } = await supabase
    .from('checklist_entries')
    .upsert(entries, { onConflict: 'user_id,spot_key', ignoreDuplicates: true })
  if (error) console.error('checklist_entries upsert failed', error)
}

/** Saves parallels a search found. Anything already known (from a saved card, by hand, or earlier) wins. */
async function rememberParallels(supabase: SupabaseClient, rows: Rainbow[]) {
  if (rows.length === 0) return
  const { error } = await supabase
    .from('set_parallels')
    .upsert(rows, { onConflict: 'user_id,parallel_key', ignoreDuplicates: true })
  if (error) console.error('set_parallels upsert failed', error)
}

/** Falls back to the app_settings column default for a collector who never opened the settings. */
async function autoLookup(supabase: SupabaseClient): Promise<boolean> {
  const { data } = await supabase.from('app_settings').select('auto_lookup').maybeSingle()
  return data?.auto_lookup ?? true
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  // `*` covers whatever else supabase-js sends; Authorization must be named explicitly.
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, *',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405)

  const authorization = req.headers.get('Authorization')
  const apiKey = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY')
  if (!authorization || !apiKey) return json({ error: 'Sign in first.' }, 401)

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, apiKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })
  // No stored session on the server, so verify the caller's token directly.
  const { data: userData, error: userError } = await supabase.auth.getUser(authorization.replace(/^Bearer /i, ''))
  if (userError || !userData.user) return json({ error: 'Sign in first.' }, 401)

  const anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })
  try {
    const body = await req.json().catch(() => ({}))
    const ids = Array.isArray(body.ids) ? (body.ids as string[]) : null
    if (body.action === 'submit') {
      const sent = await submit(supabase, anthropic, isModel(body.model) ? body.model : DEFAULT_MODEL, ids)
      if (sent.submitted) EdgeRuntime.waitUntil(callWatch(authorization, apiKey, 0))
      return json(sent)
    }
    if (body.action === 'watch') {
      EdgeRuntime.waitUntil(watch(supabase, anthropic, asStep(body.step), (step) => callWatch(authorization, apiKey, step)))
      return json({ watching: true }, 202)
    }
    if (body.action === 'poll') return json(await poll(supabase, anthropic))
    if (body.action === 'lookup' && ids) {
      const sent = await requestLookups(supabase, anthropic, ids)
      if (sent.submitted) EdgeRuntime.waitUntil(callWatch(authorization, apiKey, 0))
      return json(sent)
    }
    if (body.action === 'parallels' && Array.isArray(body.sets)) {
      const model = isModel(body.model) ? body.model : DEFAULT_MODEL
      return json(await fetchParallels(supabase, anthropic, model, body.sets, body.now === true))
    }
    if (body.action === 'poll_parallels') return json(await pollParallels(supabase, anthropic))
    if (body.action === 'cardpedia' && Array.isArray(body.sets)) {
      return json(await importRequested(supabase, body.sets, body.again === true))
    }
    return json({ error: 'Unknown action.' }, 400)
  } catch (err) {
    console.error(err)
    return json({ error: err instanceof Error ? err.message : 'Something went wrong.' }, 500)
  }
})

/** Starts the next background check in a call of its own, with its own time limit. A lost one is no harm: the app checks too. */
async function callWatch(authorization: string, apiKey: string, step: number) {
  try {
    const response = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/scan-cards`, {
      method: 'POST',
      headers: { Authorization: authorization, apikey: apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'watch', step }),
    })
    // 401: the sign-in has run out.
    if (!response.ok) console.error(`Background check ${step} not started: ${response.status}`)
    await response.body?.cancel()
  } catch (err) {
    console.error(`Background check ${step} not started`, err)
  }
}

async function watch(supabase: SupabaseClient, anthropic: Anthropic, step: number, call: (step: number) => Promise<void>) {
  await new Promise((resolve) => setTimeout(resolve, WATCH_WAIT_MS))
  const out = await poll(supabase, anthropic).then(
    ({ processing }) => processing,
    (err) => {
      console.error('Background check failed', err)
      return null
    },
  )
  const next = nextWatch(step, out)
  if (next !== null) await call(next)
}

async function submit(supabase: SupabaseClient, anthropic: Anthropic, model: Model, ids: string[] | null) {
  let query = supabase.from('card_scans').select(`id, ${SCAN_COLUMNS}, extraction`).eq('status', 'pending')
  if (ids) query = query.in('id', ids)
  const { data: scans, error } = await query
  if (error) throw error
  if (!scans.length) return { submitted: 0 }

  const urls = await photoUrls(supabase, scans)
  const system = systemPrompt(await knownNames(supabase))
  const batch = await anthropic.messages.batches.create({
    requests: scans.map((scan) => ({
      custom_id: scan.id,
      params: {
        model,
        max_tokens: 16000,
        // Same instructions for every card in the batch, so cache them.
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        ...thinking(model),
        output_config: {
          ...effort(model),
          format: { type: 'json_schema', schema: EXTRACTION_SCHEMA },
        },
        messages: [{ role: 'user', content: [...photoBlocks(scan, urls), { type: 'text', text: ['Read this card.', stackHint(asStack(scan.stack))].filter(Boolean).join(' ') }] }],
      },
    })) as unknown as Anthropic.Messages.BatchCreateParams.Request[],
  })

  const { error: updateError } = await supabase
    .from('card_scans')
    .update({ status: 'processing', batch_id: batch.id, error: null })
    .in(
      'id',
      scans.map((s) => s.id),
    )
  if (updateError) throw updateError
  // Runs on after the answer to the app; the batch takes minutes, so it's done well before the poll needs it.
  EdgeRuntime.waitUntil(askEarly(supabase, scans, batch.id))
  return { submitted: scans.length, batch_id: batch.id, model }
}

declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void }

/** Supabase ends the function after 150 seconds; cards not started by then are asked about at the poll. */
const SUBMIT_BUDGET_MS = 110_000
const POLL_BUDGET_MS = 60_000

type Asked = Scan & { id: string; extraction: Reading | null; segment: string | null }

/**
 * CardSight does much better when it's told the sport. Where the stack says it, it's asked while the AI reads;
 * a mixed stack's cards wait for the reading, which names the sport (askLate). A card read again keeps an
 * answer that could be compared, and is asked about again otherwise.
 */
async function askEarly(supabase: SupabaseClient, scans: (Scan & { extraction: Reading | null })[], batchId: string) {
  const open = scans.filter((s) => !['agrees', 'differs'].includes(s.extraction?.cardsight?.kind ?? ''))
  const known: Asked[] = []
  for (const scan of open) {
    const segment = cardSightSegment(asStack(scan.stack))
    if (segment) known.push({ ...scan, segment })
    else if (scan.extraction?.cardsight) await storeCardSight(supabase, scan, undefined, batchId)
  }
  await identifyScans(supabase, known, SUBMIT_BUDGET_MS, (scan, seen) => storeCardSight(supabase, scan, seen, batchId))
}

/** The cards just read that CardSight hasn't been asked about, with the sport the AI read. Kept at once, so a poll that fails doesn't ask twice. */
async function askLate(
  supabase: SupabaseClient,
  cards: { scan: Scan & { extraction: Reading | null; batch_id: string }; reading: Reading }[],
): Promise<Map<string, CardSight>> {
  const answers = new Map<string, CardSight>()
  const asked = cards
    .filter(({ scan }) => !scan.extraction?.cardsight)
    .map(({ scan, reading }) => ({ ...scan, segment: cardSightSegment({ sport: String(reading.sport ?? '').trim() }) }))
  await identifyScans(supabase, asked, POLL_BUDGET_MS, async (scan, seen) => {
    answers.set(scan.id, seen)
    await storeCardSight(supabase, scan, seen, (scan as unknown as { batch_id: string }).batch_id)
  })
  return answers
}

/** Only while this reading is still out: a collected one must not be overwritten. */
async function storeCardSight(
  supabase: SupabaseClient,
  scan: { id: string; extraction: Reading | null },
  cardsight: CardSight | undefined,
  batchId: string,
) {
  const { error } = await supabase
    .from('card_scans')
    .update({ extraction: { ...scan.extraction, cardsight } })
    .eq('id', scan.id)
    .eq('status', 'processing')
    .eq('batch_id', batchId)
  if (error) console.error('CardSight answer not stored', error)
}

/**
 * Has CardSight identify each scan's front photo: the unedited one, then, if that gets no sure match, the one
 * cut to the card (no holder or table around it). It's an extra check, so nothing here can fail the scan.
 */
async function identifyScans(
  supabase: SupabaseClient,
  scans: Asked[],
  budget: number,
  store: (scan: Asked, seen: CardSight) => Promise<void>,
) {
  if (!scans.length) return
  const apiKey = Deno.env.get('CARDSIGHT_API_KEY')?.trim()
  // TEMPORARY (cardsight_log): remove with the table once it's known why CardSight doesn't recognize cards.
  const log = async (scanId: string | null, outcome: string, details: Record<string, unknown> = {}) => {
    const { error } = await supabase.from('cardsight_log').insert({ scan_id: scanId, outcome, details })
    if (error) console.error('cardsight_log insert failed', error)
  }
  if (!apiKey) return await log(null, 'no_key')
  const started = Date.now()
  let stopped: CardSight | null = null
  let next = 0
  /** Every request, second tries included, waits for its turn: too many a second counts as the limit. */
  const turn = async () => {
    const at = Math.max(Date.now(), next)
    next = at + SPACING_MS
    await new Promise((resolve) => setTimeout(resolve, at - Date.now()))
  }
  const ask = async (scan: Asked, path: string, photoKind: 'uncut' | 'cut'): Promise<CardSight | null> => {
    const { data: photo, error } = await supabase.storage.from('card-photos').download(path)
    if (error) {
      await log(scan.id, 'no_photo', { error: error.message, photoKind })
      return null
    }
    await turn()
    if (stopped) return stopped
    const { seen, stop, trace } = await identify(photo, apiKey, scan.segment)
    await log(scan.id, trace.outcome, { ...trace.details, segment: scan.segment, photoKind, photo: { type: photo.type, bytes: photo.size } })
    if (stop) stopped = seen
    return seen
  }
  const one = async (scan: Asked) => {
    const first = await ask(scan, aiPhotos(scan).front, scan.front_raw_path ? 'uncut' : 'cut')
    const again = scan.front_raw_path && !stopped && Date.now() - started < budget && needsAnotherPhoto(first)
      ? await ask(scan, scan.front_image_path, 'cut')
      : null
    const seen = surer(first, again)
    if (seen) await store(scan, seen)
  }
  // A few at a time, so the budget decides how many are started.
  const waiting = [...scans]
  const worker = async () => {
    for (let scan = waiting.shift(); scan && Date.now() - started < budget; scan = waiting.shift()) {
      await one(scan).catch((err) => console.error('CardSight skipped', err))
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
}

/**
 * A batch's results; 'running' while it isn't done, 'gone' when they can't be had anymore (Anthropic keeps
 * them 29 days). Without that last one, a single old batch would stop every newer card from being collected.
 */
async function batchResults(anthropic: Anthropic, batchId: string) {
  try {
    const batch = await anthropic.messages.batches.retrieve(batchId)
    if (batch.processing_status !== 'ended') return 'running'
    if (batch.archived_at || !batch.results_url) return 'gone'
    return await anthropic.messages.batches.results(batchId)
  } catch (err) {
    if (err instanceof Anthropic.NotFoundError) return 'gone'
    throw err
  }
}

/** Cards whose batch is gone: a second look falls back to the first reading, a first reading can be sent again. */
async function releaseLostScans(supabase: SupabaseClient, batchId: string): Promise<number> {
  const { data: scans, error } = await supabase
    .from('card_scans')
    .select('id, status, extraction')
    .eq('batch_id', batchId)
    .in('status', ['processing', 'looking_up'])
  if (error) throw error
  for (const scan of scans) {
    const update =
      scan.status === 'looking_up'
        ? { status: 'ready', error: null, extraction: { ...scan.extraction, lookup: { error: 'The checklist search expired. Showing the first reading.' } } }
        : { status: 'failed', error: 'The AI’s answer expired before it was collected. Tap “Read again”.' }
    const { error: updateError } = await supabase
      .from('card_scans')
      .update(update)
      .eq('id', scan.id)
      .eq('status', scan.status)
    if (updateError) throw updateError
  }
  return scans.length
}

/** False when the app or the background check is collecting this batch already. */
async function claimBatch(supabase: SupabaseClient, batchId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('card_scans')
    .update({ error: claimMark() })
    .eq('batch_id', batchId)
    .in('status', ['processing', 'looking_up'])
    .or(unclaimed())
    .select('id')
  // Better collected twice than never.
  if (error) console.error('Batch not claimed', error)
  return error !== null || data.length > 0
}

async function poll(supabase: SupabaseClient, anthropic: Anthropic) {
  const { data: scans, error } = await supabase
    .from('card_scans')
    .select(`id, ${SCAN_COLUMNS}, status, batch_id, extraction, updated_at`)
    .in('status', ['processing', 'looking_up'])
  if (error) throw error
  await releaseStuckLookups(supabase, scans)
  const byId = new Map(scans.map((s) => [s.id, s]))
  const batchIds = [...new Set(scans.map((s) => s.batch_id).filter(Boolean))] as string[]

  let updated = 0
  let stillProcessing = 0
  const toLookUp: ScanWithReading[] = []
  const spent: UsageRow[] = []
  const lookUpNow = scans.some((s) => s.status === 'processing') ? await autoLookup(supabase) : false
  const learned: Entry[] = []
  const learnedParallels: Rainbow[] = []
  const db = cardDatabase(supabase)
  const finished: Anthropic.Messages.MessageBatchIndividualResponse[] = []
  for (const batchId of batchIds) {
    const results = await batchResults(anthropic, batchId)
    if (results === 'running') stillProcessing += scans.filter((s) => s.batch_id === batchId).length
    else if (results === 'gone') updated += await releaseLostScans(supabase, batchId)
    else if (await claimBatch(supabase, batchId)) for await (const result of results) finished.push(result)
    else stillProcessing += scans.filter((s) => s.batch_id === batchId).length
  }

  // First readings, and the baseball sets among them seen for the first time: their Cardpedia page goes
  // into the card database before any card is checked against it.
  const readings = new Map<string, ReturnType<typeof toScanUpdate>>()
  for (const result of finished) {
    if (byId.get(result.custom_id)?.status === 'processing') readings.set(result.custom_id, toScanUpdate(result))
  }
  await importNewSets(
    supabase,
    [...readings.values()].flatMap((u) => (u.status === 'ready' && u.extraction ? [u.extraction as Reading] : [])),
    db,
  )
  // A reading that doesn't fit its set may be the same card from the year before or after, so those
  // checklists are fetched too: the second look then has the right card on its shortlist.
  const seenNow = await askLate(
    supabase,
    [...readings].flatMap(([id, u]) => (u.status === 'ready' && u.extraction ? [{ scan: byId.get(id)!, reading: u.extraction as Reading }] : [])),
  )
  const checked = new Map<string, Reading>()
  for (const [id, update] of readings) {
    if (update.status === 'ready' && update.extraction) {
      const cardsight = seenNow.get(id) ?? ((byId.get(id)?.extraction ?? {}) as Reading).cardsight
      checked.set(id, await checkFirst({ ...(update.extraction as Reading), cardsight }, db))
    }
  }
  await importNeighbors(supabase, [...checked.values()], db)

  // Second looks can move a card to a set that isn't known yet; it's needed to check their answers.
  const lookups = new Map<string, ReturnType<typeof toLookupUpdate>>()
  for (const result of finished) {
    const scan = byId.get(result.custom_id)
    if (scan?.status === 'looking_up') lookups.set(scan.id, toLookupUpdate(result, scan.extraction as Reading))
  }
  await importNewSets(supabase, [...lookups.values()].flatMap((l) => (l.answer ? [l.answer] : [])), db)
  // Short prints, by the code on the back. The second look can move a card to another set, so it's checked again.
  const codePages = await backCodePages(supabase, [
    ...checked.values(),
    ...[...lookups.values()].flatMap((l) => (l.answer ? [l.answer] : [])),
  ])

  for (const result of finished) {
    const scan = byId.get(result.custom_id)
    if (result.result.type === 'succeeded') {
      spent.push(usageRow(scan?.status === 'looking_up' ? 'lookup' : 'read', result.result.message, true))
    }
    if (!scan) continue // reviewed or deleted meanwhile
    if (scan.status === 'looking_up') {
      const { update, setParallels, answer } = lookups.get(scan.id)!
      if (answer) {
        update.extraction.back = checkBackCode((scan.extraction as Reading).back_code, codePages(answer))
        // The second look's answer is checked like the first; what still doesn't fit goes to the collector.
        const { check } = verify(answer, await db.spots(answer), await db.parallels(answer))
        const lookup = update.extraction.lookup as { confirmed?: string[] }
        const confirmed = lookup.confirmed ?? []
        let open = openConflict(check, confirmed)
        const seen = (scan.extraction as Reading).cardsight
        if (seen) {
          const cardsight = compare(seen, answer)
          update.extraction.cardsight = cardsight
          if (cardsight.kind === 'differs' && open?.kind !== 'conflict') {
            open = openConflict(asConflict(cardsight), confirmed) ?? open
          }
        }
        update.extraction.lookup = { ...lookup, check: open }
      }
      // Only if still waiting: the card may have been saved while the lookup ran.
      const { error: updateError } = await supabase
        .from('card_scans')
        .update(update)
        .eq('id', scan.id)
        .eq('status', 'looking_up')
      if (updateError) throw updateError
      const lookup = (update.extraction as { lookup?: Record<string, unknown> & { check?: Check | null } }).lookup
      // An answer the checklist still disputes isn't something to learn from. Nor is one that may rest on
      // CardSight's catalog instead of a page it found: their terms don't allow building a checklist from it.
      const sourced = !gaveHint((scan.extraction as Reading).cardsight) || Boolean((lookup?.sources as unknown[] | undefined)?.length)
      const entry = lookup?.fields && lookup.check?.kind !== 'conflict' && sourced
        ? entryFromSearch(
            lookup.fields as Record<string, unknown>,
            (lookup.still_uncertain as string[]) ?? [],
            (lookup.sources as { url: string }[] | undefined)?.[0]?.url ?? null,
          )
        : null
      if (entry) learned.push(entry)
      const fields = lookup?.fields as Record<string, unknown> | undefined
      if (setParallels.length && typeof fields?.year === 'string' && typeof fields?.set_name === 'string') {
        const source = (lookup?.sources as { url: string }[] | undefined)?.[0]?.url ?? null
        learnedParallels.push(...rowsFromSearch(fields.year, fields.set_name, setParallels, source))
      }
    } else {
      const update = readings.get(scan.id) ?? toScanUpdate(result)
      const reading = checked.get(scan.id)
      if (reading) update.extraction = { ...reading, back: checkBackCode(reading.back_code, codePages(reading)) }
      const next = reading ? triage(reading, reading.check) : null
      if (next) update.extraction = { ...update.extraction, triage: next }
      // With automatic lookups off, the card waits in review with a "Check checklist" button instead.
      // Otherwise the checklist cache goes first: if it settles every doubt, no web search is needed.
      if (next === 'lookup' && lookUpNow) {
        const reading = update.extraction as Reading
        const fromCache = fromDatabase(reading, await db.spots(reading))
        if (fromCache) update.extraction = { ...update.extraction, lookup: fromCache }
        else Object.assign(update, { status: 'looking_up', batch_id: null })
      }
      // Claiming the row by its status means two polls at once can't both send its lookup.
      const { data: claimed, error: updateError } = await supabase
        .from('card_scans')
        .update(update)
        .eq('id', scan.id)
        .eq('status', 'processing')
        .select('id')
      if (updateError) throw updateError
      if (update.status === 'looking_up' && claimed.length) {
        toLookUp.push({ ...scan, extraction: update.extraction as Reading })
      }
    }
    updated++
  }

  await logUsage(supabase, spent)
  await rememberSearches(supabase, learned)
  await rememberParallels(supabase, learnedParallels)
  if (toLookUp.length) await sendLookupsOrRelease(supabase, anthropic, toLookUp)
  return { updated, processing: stillProcessing + toLookUp.length }
}

/**
 * A first reading against the card database: a print run can settle the parallel for free, then the
 * player, number, set and parallel are checked against the set's checklist, however sure the AI was, and
 * compared with what CardSight made of the photo.
 */
async function checkFirst(first: Reading, db: CardDatabase): Promise<Reading> {
  const parallels = await db.parallels(first)
  const settled = settleParallel(first, parallels)
  const named: Reading = settled ? { ...settled.reading, rainbow: settled.rainbow } : first
  // A parallel its print run settled needs no word from the grading label.
  const reading = settled?.rainbow.kind === 'settled' ? named : (checkLabel(named) as Reading)
  const verified = verify(reading, await db.spots(reading), parallels)
  return withCardSight({ ...verified.reading, check: verified.check }, first.cardsight)
}

/** The card database can settle doubts, but not a reading it disagrees with: that needs another look. */
const fromDatabase = (reading: Reading, spots: Entry[]) =>
  reading.check?.kind === 'conflict' ? null : resolveFromCache(reading, spots, FIELDS)

/** The checklist pass on request, for cards already read (whatever the triage said). Once per card. */
async function requestLookups(supabase: SupabaseClient, anthropic: Anthropic, ids: string[]) {
  const { data, error } = await supabase
    .from('card_scans')
    .update({ status: 'looking_up', batch_id: null })
    .in('id', ids)
    .eq('status', 'ready')
    .not('extraction', 'is', null)
    .is('extraction->lookup', null)
    .select(`id, ${SCAN_COLUMNS}, extraction`)
  if (error) throw error
  const scans = data as ScanWithReading[]
  if (scans.length === 0) return { submitted: 0 }
  // Cards the set's parallel list or the checklist cache can settle don't need a web search. A baseball
  // set not looked for on Cardpedia yet is looked for first.
  const db = cardDatabase(supabase)
  await importNewSets(supabase, scans.map((s) => s.extraction), db)
  const toSearch: ScanWithReading[] = []
  for (const scan of scans) {
    const reading = await checkFirst(scan.extraction, db)
    const rainbow = reading.rainbow as RainbowNote | undefined
    const nothingLeft = rainbow?.kind === 'settled' && !reading.uncertain_fields?.length
    const fromCache = nothingLeft ? null : fromDatabase(reading, await db.spots(reading))
    if (!nothingLeft && !fromCache) {
      toSearch.push({ ...scan, extraction: reading })
      continue
    }
    const { error: updateError } = await supabase
      .from('card_scans')
      .update({ status: 'ready', extraction: fromCache ? { ...reading, lookup: fromCache } : reading })
      .eq('id', scan.id)
    if (updateError) throw updateError
  }
  if (toSearch.length) await sendLookupsOrRelease(supabase, anthropic, toSearch)
  return { submitted: toSearch.length, cached: scans.length - toSearch.length }
}

async function sendLookupsOrRelease(supabase: SupabaseClient, anthropic: Anthropic, scans: ScanWithReading[]) {
  try {
    await submitLookups(supabase, anthropic, scans)
  } catch (err) {
    console.error(err)
    // The reading is still good: show it, and say the search didn't happen.
    const message = err instanceof Error ? err.message : 'unknown error'
    for (const scan of scans) {
      await supabase
        .from('card_scans')
        .update({
          status: 'ready',
          extraction: { ...scan.extraction, lookup: { error: `The checklist search couldn’t start (${message}).` } },
        })
        .eq('id', scan.id)
    }
  }
}

async function submitLookups(supabase: SupabaseClient, anthropic: Anthropic, scans: ScanWithReading[]) {
  const urls = await photoUrls(supabase, scans)
  const system = systemPrompt(await knownNames(supabase))
  const db = cardDatabase(supabase)
  const known = await Promise.all(
    scans.map(async (scan) => ({ spots: await db.spots(scan.extraction), rainbow: await db.parallels(scan.extraction) })),
  )
  const batch = await anthropic.messages.batches.create({
    requests: scans.map((scan, i) => {
      const model = isModel(scan.extraction.model) ? scan.extraction.model : DEFAULT_MODEL
      const { spots, rainbow } = known[i]
      const hint = [
        stackHint(asStack(scan.stack)),
        cacheHint(findSpot(scan.extraction, spots)),
        secondLookHint(scan.extraction, spots, scan.extraction.check ?? null),
        cardSightHint(scan.extraction.cardsight),
        rainbowHint(scan.extraction, rainbow),
      ]
        .filter(Boolean)
        .join('\n')
      // Without a parallel list for this set yet, the search brings one back if it comes across it.
      const askForParallels = !hasList(scan.extraction, rainbow)
      return {
        custom_id: scan.id,
        params: {
          model,
          max_tokens: 16000,
          system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
          ...thinking(model),
          ...(model === 'claude-haiku-4-5' ? {} : { output_config: effort(model) }),
          tools: [searchTool(model), RECORD_CARD_TOOL],
          messages: [
            {
              role: 'user',
              content: [
                ...photoBlocks(scan, urls),
                { type: 'text', text: lookupInstructions(scan.extraction, hint, askForParallels) },
              ],
            },
          ],
        },
      }
    }) as unknown as Anthropic.Messages.BatchCreateParams.Request[],
  })
  const { error } = await supabase
    .from('card_scans')
    .update({ batch_id: batch.id })
    .in(
      'id',
      scans.map((s) => s.id),
    )
  if (error) throw error
}

/** A lookup claimed but never sent stays on screen as its first reading rather than "checking" forever. */
async function releaseStuckLookups(
  supabase: SupabaseClient,
  scans: { id: string; status: string; batch_id: string | null; extraction: unknown; updated_at: string }[],
) {
  const cutoff = Date.now() - STUCK_LOOKUP_MS
  for (const scan of scans) {
    if (scan.status !== 'looking_up' || scan.batch_id || Date.parse(scan.updated_at) > cutoff) continue
    await supabase
      .from('card_scans')
      .update({
        status: 'ready',
        extraction: { ...(scan.extraction as Reading), lookup: { error: 'The checklist search didn’t start.' } },
      })
      .eq('id', scan.id)
      .eq('status', 'looking_up')
  }
}

function toScanUpdate(result: Anthropic.Messages.MessageBatchIndividualResponse): {
  status: string
  error?: string | null
  extraction?: Record<string, unknown>
} {
  if (result.result.type !== 'succeeded') {
    return { status: 'failed', error: `${failureReason(result)} Fill it in by hand, or try reading it again.` }
  }
  const message = result.result.message
  const usage = { model: message.model, usage: message.usage }
  if (message.stop_reason === 'refusal') {
    return { status: 'failed', error: 'The AI declined to read this card. Fill it in by hand.', extraction: usage }
  }
  const text = message.content.find((block) => block.type === 'text')
  try {
    if (message.stop_reason !== 'end_turn' || !text || text.type !== 'text') throw new Error('incomplete')
    return { status: 'ready', error: null, extraction: { ...JSON.parse(text.text), ...usage } }
  } catch {
    return { status: 'failed', error: 'The AI’s answer was incomplete. Try reading it again.', extraction: usage }
  }
}

type ParallelGroup = { insert_name?: unknown; parallels?: unknown }

/**
 * Folds the checklist pass into the reading. Whatever happens, the card lands in review: never another
 * lookup. Also returns the set's parallel list, when the search was asked for it and found one, and the
 * answer as a reading, to check against the card database.
 */
function toLookupUpdate(
  result: Anthropic.Messages.MessageBatchIndividualResponse,
  reading: Reading,
): { update: { status: string; error: null; extraction: Record<string, unknown> }; setParallels: ParallelGroup[]; answer: Reading | null } {
  const done = (lookup: Record<string, unknown>, setParallels: ParallelGroup[] = [], answer: Reading | null = null) => ({
    update: { status: 'ready', error: null, extraction: { ...reading, lookup } as Record<string, unknown> },
    setParallels,
    answer,
  })
  if (result.result.type !== 'succeeded') return done({ error: `${failureReason(result)} Showing the first reading.` })

  const message = result.result.message
  const cost = {
    model: message.model,
    usage: message.usage,
    searches: message.usage.server_tool_use?.web_search_requests ?? 0,
  }
  const call = message.content.find(
    (block): block is Anthropic.Messages.ToolUseBlock => block.type === 'tool_use' && block.name === 'record_card',
  )
  // Any other stop (cut off, or an answer that never fit the schema) means the call can't be trusted.
  if (!call || message.stop_reason !== 'tool_use') {
    return done({ ...cost, error: 'The checklist search didn’t finish. Showing the first reading.' })
  }
  const input = call.input as Record<string, unknown>

  const sources = sourcesFrom(message, input)

  const fields = Object.fromEntries(FIELDS.map((f) => [f, input[f]]))
  // A field the first reading didn't have (it's from before the field was added) is new, not corrected.
  const changed = FIELDS.filter((f) => reading[f] !== undefined && normalize(input[f]) !== normalize(reading[f]))
  return done(
    {
      ...cost,
      fields,
      changed,
      confirmed: input.confirmed_fields ?? [],
      still_uncertain: input.still_uncertain ?? [],
      sources,
      notes: input.notes ?? '',
    },
    Array.isArray(input.set_parallels) ? (input.set_parallels as ParallelGroup[]) : [],
    { ...fields, slab_label: reading.slab_label, uncertain_fields: (input.still_uncertain as string[] | undefined) ?? [] },
  )
}

/** The links the model relied on, kept only if they really came back from a search, with their page titles. */
function sourcesFrom(message: Anthropic.Messages.Message, input: Record<string, unknown>) {
  const seen = new Map<string, string>()
  for (const block of message.content as unknown as { type: string; content?: unknown }[]) {
    if (block.type !== 'web_search_tool_result' || !Array.isArray(block.content)) continue
    for (const hit of block.content as { url?: string; title?: string }[]) {
      if (hit.url) seen.set(hit.url, hit.title ?? hit.url)
    }
  }
  return ((input.source_urls as string[] | undefined) ?? [])
    .filter((url) => seen.has(url))
    .slice(0, 3)
    .map((url) => ({ url, title: seen.get(url) }))
}

/** Dynamic filtering trims search results before they reach the model; Haiku 4.5 predates it. */
function searchTool(model: Model) {
  return model === 'claude-haiku-4-5'
    ? { type: 'web_search_20250305', name: 'web_search', max_uses: LOOKUP_MAX_SEARCHES }
    : { type: 'web_search_20260209', name: 'web_search', max_uses: LOOKUP_MAX_SEARCHES }
}

function failureReason(result: Anthropic.Messages.MessageBatchIndividualResponse): string {
  return result.result.type === 'errored'
    ? `The AI request failed (${result.result.error.error?.type ?? 'error'}).`
    : `The AI request ${result.result.type}.`
}

const normalize = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase() : (value ?? null))

/** Haiku 4.5 predates adaptive thinking and effort; the newer models think before answering. */
function thinking(model: Model) {
  return model === 'claude-haiku-4-5' ? {} : { thinking: { type: 'adaptive' } }
}

function effort(model: Model) {
  return model === 'claude-haiku-4-5' ? {} : { effort: 'medium' }
}

async function photoUrls(supabase: SupabaseClient, scans: Scan[]): Promise<Map<string, string>> {
  const paths = scans.flatMap((s) => Object.values(aiPhotos(s)).filter(Boolean)) as string[]
  const { data, error } = await supabase.storage.from('card-photos').createSignedUrls(paths, PHOTO_URL_SECONDS)
  if (error) throw error
  return new Map(data.flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl] as const] : [])))
}

/** The photos the AI reads: unedited where they were kept, since touching up shifts the colors that tell parallels apart. */
const aiPhotos = (scan: Scan) => ({
  front: scan.front_raw_path ?? scan.front_image_path,
  back: scan.back_raw_path ?? scan.back_image_path,
})

function photoBlocks(scan: Scan, urls: Map<string, string>) {
  const { front, back } = aiPhotos(scan)
  return [
    { type: 'text', text: 'Front:' },
    { type: 'image', source: { type: 'url', url: urls.get(front)! } },
    ...(back
      ? [
          { type: 'text', text: 'Back:' },
          { type: 'image', source: { type: 'url', url: urls.get(back)! } },
        ]
      : [{ type: 'text', text: 'No photo of the back was taken.' }]),
  ]
}

/** The collector's own spellings, so the AI reuses them. */
async function knownNames(supabase: SupabaseClient): Promise<KnownNames> {
  const { data, error } = await supabase
    .from('cards')
    .select('set_name, insert_name, parallel, team')
    .order('created_at', { ascending: false })
    .limit(5000)
  if (error) throw error
  const distinct = (key: keyof KnownNames) =>
    [...new Set(data.map((c) => c[key]).filter((v): v is string => Boolean(v)))].slice(0, MAX_KNOWN_NAMES)
  return {
    set_name: distinct('set_name'),
    insert_name: distinct('insert_name'),
    parallel: distinct('parallel'),
    team: distinct('team'),
  }
}

// ---- Set parallel lists ----

type SetRef = { year: string; set_name: string }
type FetchRow = { id: string; year: string; set_name: string; status: string; batch_id: string | null; found: number | null }

const setRefOf = (row: SetRef): SetRef => ({ year: row.year, set_name: row.set_name })

/**
 * Fetches each set's parallel list with one web-search request per set. Sets being fetched, or already
 * fetched with results, are skipped. `now` answers right away (the card form waits for it); otherwise
 * the requests go out as a half-price batch that pollParallels collects.
 */
async function fetchParallels(
  supabase: SupabaseClient,
  anthropic: Anthropic,
  model: Model,
  requested: unknown[],
  now: boolean,
) {
  const sets = new Map<string, SetRef>()
  for (const item of requested as Partial<SetRef>[]) {
    const year = typeof item?.year === 'string' ? item.year.trim() : ''
    const setName = typeof item?.set_name === 'string' ? item.set_name.trim() : ''
    if (year && setName) sets.set(setKey({ year, set_name: setName }), { year, set_name: setName })
  }
  const { data: existing, error } = await supabase.from('parallel_fetches').select('year, set_name, status, found')
  if (error) throw error
  for (const row of existing) {
    if (row.status === 'pending' || (row.status === 'done' && (row.found ?? 0) > 0)) sets.delete(setKey(row))
  }
  const todo = [...sets.values()]
  if (todo.length === 0) return { submitted: 0, results: [] }

  const { data: claimed, error: claimError } = await supabase
    .from('parallel_fetches')
    .upsert(
      todo.map((s) => ({ ...s, status: 'pending', batch_id: null, found: null, notes: null, error: null })),
      { onConflict: 'user_id,set_key' },
    )
    .select('id, year, set_name, status, batch_id, found')
  if (claimError) throw claimError
  const rows = claimed as FetchRow[]
  const inserts = await insertNamesBySet(supabase)

  if (now) {
    const results = await Promise.all(rows.map((row) => fetchOneNow(supabase, anthropic, model, row, inserts)))
    return { submitted: rows.length, results }
  }
  try {
    const batch = await anthropic.messages.batches.create({
      requests: rows.map((row) => ({
        custom_id: row.id,
        params: parallelsRequest(model, row, inserts),
      })) as unknown as Anthropic.Messages.BatchCreateParams.Request[],
    })
    const { error: updateError } = await supabase
      .from('parallel_fetches')
      .update({ batch_id: batch.id })
      .in(
        'id',
        rows.map((r) => r.id),
      )
    if (updateError) throw updateError
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown error'
    await supabase
      .from('parallel_fetches')
      .update({ status: 'failed', error: `The search couldn’t start (${message}).` })
      .in(
        'id',
        rows.map((r) => r.id),
      )
    throw err
  }
  return { submitted: rows.length, results: [] }
}

function parallelsRequest(model: Model, set: SetRef, inserts: Map<string, string[]>) {
  return {
    model,
    max_tokens: 16000,
    system: 'You research sports trading card checklists for a collector.',
    ...thinking(model),
    ...(model === 'claude-haiku-4-5' ? {} : { output_config: { effort: 'low' } }),
    tools: [searchTool(model), RECORD_PARALLELS_TOOL],
    messages: [
      {
        role: 'user' as const,
        content: parallelsInstructions(set.year, set.set_name, inserts.get(setKey(set)) ?? []),
      },
    ],
  }
}

/** One set, answered right away. A long search can pause mid-turn; it's continued a few times. */
async function fetchOneNow(
  supabase: SupabaseClient,
  anthropic: Anthropic,
  model: Model,
  row: FetchRow,
  inserts: Map<string, string[]>,
) {
  const request = parallelsRequest(model, row, inserts)
  const messages: Anthropic.Messages.MessageParam[] = [...request.messages]
  const spent: UsageRow[] = []
  try {
    let message: Anthropic.Messages.Message | null = null
    for (let turn = 0; turn < 4; turn++) {
      message = (await anthropic.messages.create({
        ...request,
        messages,
      } as unknown as Anthropic.Messages.MessageCreateParamsNonStreaming)) as Anthropic.Messages.Message
      spent.push(usageRow('parallels', message, false))
      if (message.stop_reason !== 'pause_turn') break
      messages.push({ role: 'assistant', content: message.content })
    }
    return await finishFetch(supabase, row, message!)
  } catch (err) {
    console.error(err)
    const error = `The search failed (${err instanceof Error ? err.message : 'unknown error'}).`
    await supabase.from('parallel_fetches').update({ status: 'failed', error }).eq('id', row.id)
    return { ...setRefOf(row), found: 0, error }
  } finally {
    await logUsage(supabase, spent)
  }
}

/** Saves what a parallel-list search recorded and closes its fetch row. */
async function finishFetch(supabase: SupabaseClient, row: FetchRow, message: Anthropic.Messages.Message) {
  const call = message.content.find(
    (block): block is Anthropic.Messages.ToolUseBlock => block.type === 'tool_use' && block.name === 'record_parallels',
  )
  if (!call || message.stop_reason !== 'tool_use') {
    const error = 'The search didn’t finish.'
    await supabase.from('parallel_fetches').update({ status: 'failed', error }).eq('id', row.id)
    return { ...setRefOf(row), found: 0, error }
  }
  const input = call.input as Record<string, unknown>
  const source = sourcesFrom(message, input)[0]?.url ?? null
  const groups = Array.isArray(input.groups) ? (input.groups as ParallelGroup[]) : []
  const rows = rowsFromSearch(row.year, row.set_name, groups, source)
  await rememberParallels(supabase, rows)
  const notes = typeof input.notes === 'string' ? input.notes : ''
  await supabase
    .from('parallel_fetches')
    .update({ status: 'done', found: rows.length, notes, error: null })
    .eq('id', row.id)
  return { ...setRefOf(row), found: rows.length, notes }
}

/** Collects finished parallel-list batches. Fetches claimed but never sent are released as failed. */
async function pollParallels(supabase: SupabaseClient, anthropic: Anthropic) {
  const { data, error } = await supabase
    .from('parallel_fetches')
    .select('id, year, set_name, status, batch_id, found, updated_at')
    .eq('status', 'pending')
  if (error) throw error
  const pending = data as (FetchRow & { updated_at: string })[]
  const cutoff = Date.now() - STUCK_LOOKUP_MS
  for (const row of pending) {
    if (row.batch_id || Date.parse(row.updated_at) > cutoff) continue
    await supabase
      .from('parallel_fetches')
      .update({ status: 'failed', error: 'The search didn’t start.' })
      .eq('id', row.id)
      .eq('status', 'pending')
  }
  const byId = new Map(pending.map((r) => [r.id, r]))
  const spent: UsageRow[] = []
  let stillPending = 0
  let updated = 0
  for (const batchId of [...new Set(pending.map((r) => r.batch_id).filter(Boolean))] as string[]) {
    const results = await batchResults(anthropic, batchId)
    if (results === 'running') {
      stillPending += pending.filter((r) => r.batch_id === batchId).length
      continue
    }
    if (results === 'gone') {
      const { error: lostError } = await supabase
        .from('parallel_fetches')
        .update({ status: 'failed', error: 'The answer expired before it was collected.' })
        .eq('batch_id', batchId)
      if (lostError) throw lostError
      continue
    }
    for await (const result of results) {
      const row = byId.get(result.custom_id)
      if (!row) continue
      if (result.result.type === 'succeeded') {
        spent.push(usageRow('parallels', result.result.message, true))
        await finishFetch(supabase, row, result.result.message)
      } else {
        await supabase
          .from('parallel_fetches')
          .update({ status: 'failed', error: failureReason(result) })
          .eq('id', row.id)
      }
      updated++
    }
  }
  await logUsage(supabase, spent)
  return { updated, pending: stillPending }
}

/** The insert names the collector already uses, per set, so a fetched list reuses their spelling. */
async function insertNamesBySet(supabase: SupabaseClient): Promise<Map<string, string[]>> {
  const { data, error } = await supabase.from('cards').select('year, set_name, insert_name').limit(5000)
  if (error) throw error
  const bySet = new Map<string, Set<string>>()
  for (const card of data as (SetRef & { insert_name: string | null })[]) {
    const name = card.insert_name?.trim()
    if (!name) continue
    const key = setKey(card)
    bySet.set(key, (bySet.get(key) ?? new Set<string>()).add(name))
  }
  return new Map([...bySet].map(([key, names]) => [key, [...names]]))
}

// ---- Codes on the back ----

const CODE_HEADERS = { 'User-Agent': 'sports-cards/1.0 (personal card collection app)' }
/** The lists grow as collectors report codes, so a page is read again after this long. */
const CODE_PAGE_DAYS = 30
/** Pages read in one poll, a few at a time. Cards beyond that go unchecked rather than hold up the readings. */
const MAX_CODE_PAGES = 24
const CODE_PAGES_AT_ONCE = 4

type CodePageRow = { year: string; slug: string; status: string; codes: BackCode[]; source_url: string | null; fetched_at: string }

/**
 * The back code lists for these cards' sets, read from Rorz Cards where they aren't stored yet. An extra
 * check, so nothing here can fail the readings.
 */
async function backCodePages(supabase: SupabaseClient, readings: Reading[]): Promise<(reading: Reading) => CodePage[]> {
  const pages = new Map<string, CodePageRow>()
  const id = (year: unknown, slug: string) => `${text(year)}/${slug}`
  try {
    const wanted = new Map(readings.flatMap((r) => codeSlugs(r).map((slug) => [id(r.year, slug), { year: text(r.year), slug }] as const)))
    if (wanted.size === 0) return () => []
    const { data, error } = await supabase
      .from('back_code_pages')
      .select('year, slug, status, codes, source_url, fetched_at')
      .in('year', [...new Set([...wanted.values()].map((w) => w.year))])
    if (error) throw error
    for (const row of data as CodePageRow[]) pages.set(id(row.year, row.slug), row)
    const fresh = Date.now() - CODE_PAGE_DAYS * 24 * 3600_000
    const todo = [...wanted].filter(([key]) => {
      const known = pages.get(key)
      return !known || known.status === 'failed' || Date.parse(known.fetched_at) < fresh
    })
    for (let i = 0; i < Math.min(todo.length, MAX_CODE_PAGES); i += CODE_PAGES_AT_ONCE) {
      const some = todo.slice(i, Math.min(i + CODE_PAGES_AT_ONCE, MAX_CODE_PAGES))
      const rows = await Promise.all(some.map(([, page]) => fetchCodePage(page)))
      // A page that can't be reached now keeps what it said before.
      const news = rows.filter((row) => row.status !== 'failed' || !pages.get(id(row.year, row.slug))?.codes.length)
      for (const row of news) pages.set(id(row.year, row.slug), row)
      if (news.length === 0) continue
      const { error: saveError } = await supabase.from('back_code_pages').upsert(news, { onConflict: 'user_id,year,slug' })
      if (saveError) console.error('back_code_pages upsert failed', saveError)
    }
  } catch (err) {
    console.error('Back codes skipped', err)
  }
  return (reading) =>
    codeSlugs(reading).flatMap((slug) => {
      const page = pages.get(id(reading.year, slug))
      return page?.codes.length ? [{ codes: page.codes, source_url: page.source_url ?? CODE_LOOKUP }] : []
    })
}

async function fetchCodePage({ year, slug }: { year: string; slug: string }): Promise<CodePageRow> {
  const source_url = `${CODE_LOOKUP}${year}/${slug}/`
  const row = { year, slug, codes: [], source_url, fetched_at: new Date().toISOString() }
  try {
    const response = await fetch(source_url, { headers: CODE_HEADERS, signal: AbortSignal.timeout(8_000) })
    if (response.status === 404) return { ...row, status: 'not_found' }
    if (!response.ok) throw new Error(`Rorz Cards answered ${response.status}`)
    const codes = parseCodePage(await response.text())
    // A page without a single code means its layout changed.
    if (codes.length === 0) throw new Error(`No codes found on ${source_url}`)
    return { ...row, status: 'done', codes }
  } catch (err) {
    console.error('Back code page not read', err)
    return { ...row, status: 'failed' }
  }
}

// ---- Baseball Cardpedia ----

const CARDPEDIA_API = 'https://baseballcardpedia.com/api.php'
const CARDPEDIA_PAGE = 'https://baseballcardpedia.com/index.php/'
// MediaWiki asks API clients to say who they are.
const CARDPEDIA_HEADERS = {
  'User-Agent': 'sports-cards/1.0 (personal card collection app; https://github.com/joeydunn22/sports-cards)',
}
/** Sets looked for in one call; more wait for the next card from them, or for the Sets page. */
const MAX_IMPORTS = 6
/** Rows per insert, comfortably inside a request's size limit. */
const CHUNK = 500

type ImportResult = SetRef & {
  status: 'done' | 'not_found' | 'failed'
  page: string | null
  parallels: number
  cards: number
  error: string | null
}

async function cardpedia(params: Record<string, string>): Promise<Record<string, unknown>> {
  const query = new URLSearchParams({ format: 'json', formatversion: '2', ...params })
  const response = await fetch(`${CARDPEDIA_API}?${query}`, {
    headers: CARDPEDIA_HEADERS,
    signal: AbortSignal.timeout(25_000),
  })
  if (!response.ok) throw httpError(response.status)
  return await response.json()
}

/**
 * The first of these pages that exists, opened one by one, or null. A name may redirect to another page,
 * which can hold the set as its Chrome version; a guessed name only counts if it leads to the same year.
 */
async function openPage(set: SetRef, names: PageMatch[], byHand: boolean) {
  for (const { title, variant } of names) {
    const page = readPage(await cardpedia({ action: 'parse', page: title, prop: 'text', redirects: '1' }))
    if (!page || (!byHand && !page.title.startsWith(set.year.trim()))) continue
    return { ...page, variant: matchPage(set.year, set.set_name, [page.title])?.variant ?? variant }
  }
  return null
}

async function insertInChunks(supabase: SupabaseClient, table: string, rows: object[], onConflict: string) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await supabase.from(table).upsert(rows.slice(i, i + CHUNK), { onConflict, ignoreDuplicates: true })
    if (error) throw error
  }
}

/**
 * Reads one set's Cardpedia page into the card database and records how it went. The page is found by
 * name (see pageNames) unless one is given. Its parallels replace earlier Cardpedia and AI-searched ones
 * for the set; parallels from saved cards or typed by hand, and checklist spots already known, are kept.
 */
async function importSet(
  supabase: SupabaseClient,
  set: SetRef,
  { page, inserts }: { page?: string; inserts: Map<string, string[]> },
): Promise<ImportResult> {
  const base = { ...setRefOf(set), page: null, parallels: 0, cards: 0, error: null }
  let result: ImportResult
  try {
    const names = page ? [{ title: page, variant: null }] : pageNames(set.year, set.set_name)
    const found = await openPage(set, names, Boolean(page))
    if (!found) {
      const tried = names.map((n) => `“${n.title}”`).join(' or ')
      result = { ...base, status: 'not_found', error: `Baseball Cardpedia has no page called ${tried}.` }
    } else {
      const parsed = parseSetPage(found.html, found.variant, found.title.replace(/^\S+ /, ''))
      const theirs = inserts.get(setKey(set)) ?? []
      const source_url = CARDPEDIA_PAGE + encodeURIComponent(found.title.replace(/ /g, '_')).replace(/%2F/g, '/')
      const tagged = { source: 'cardpedia', source_url }
      const parallels = withCollectorInserts(parsed.parallels, theirs).map((p) => ({ ...setRefOf(set), ...p, ...tagged }))
      const cards = withCollectorInserts(parsed.cards, theirs).map((c) => ({
        ...setRefOf(set),
        ...c,
        team: null,
        sport: null,
        ...tagged,
      }))
      const key = setKey(set)
      if (parallels.length) {
        const { error } = await supabase.from('set_parallels').delete().eq('set_key', key).in('source', ['cardpedia', 'search'])
        if (error) throw error
        await insertInChunks(supabase, 'set_parallels', parallels, 'user_id,parallel_key')
      }
      if (cards.length) {
        const { error } = await supabase.from('checklist_entries').delete().eq('set_key', key).eq('source', 'cardpedia')
        if (error) throw error
        await insertInChunks(supabase, 'checklist_entries', cards, 'user_id,spot_key')
      }
      result = {
        ...base,
        status: 'done',
        page: found.variant ? `${found.title} (${found.variant})` : found.title,
        parallels: parallels.length,
        cards: cards.length,
      }
    }
  } catch (err) {
    console.error(err)
    result = { ...base, status: 'failed', error: err instanceof Error ? err.message : 'unknown error' }
  }
  const { error } = await supabase.from('cardpedia_imports').upsert(result, { onConflict: 'user_id,set_key' })
  if (error) console.error('cardpedia_imports upsert failed', error)
  return result
}

/** Several sets, a few at a time. Stops when the site turns us away. */
async function importSets(supabase: SupabaseClient, sets: (SetRef & { page?: string })[]): Promise<ImportResult[]> {
  if (sets.length === 0) return []
  const inserts = await insertNamesBySet(supabase)
  const results: ImportResult[] = []
  for (let i = 0; i < sets.length; i += 3) {
    const some = sets.slice(i, i + 3).map((s) => importSet(supabase, setRefOf(s), { page: s.page, inserts }))
    results.push(...(await Promise.all(some)))
    if (results.some((r) => isRefusal(r.error))) break
  }
  return results
}

const isBaseball = (sport: unknown) => /baseball/i.test(text(sport))

/** The keys of the sets not to look for by themselves: read, not due another try, or all while the site turns us away. */
async function importedSets(supabase: SupabaseClient, keys: string[]): Promise<Set<string>> {
  const last = await supabase.from('cardpedia_imports').select('error').order('updated_at', { ascending: false }).limit(1)
  if (last.error) throw last.error
  if (isRefusal(last.data[0]?.error)) return new Set(keys)
  const { data, error } = await supabase
    .from('cardpedia_imports')
    .select('set_key, status, updated_at, error')
    .in('set_key', keys)
  if (error) throw error
  return new Set(data.filter((row) => !retryDue(row)).map((row) => row.set_key as string))
}

/**
 * Baseball sets among these readings not yet found on Cardpedia (or due another try) get looked for now, so
 * their parallel list and checklist are there before the readings are checked against them.
 */
async function importNewSets(supabase: SupabaseClient, readings: Reading[], db: CardDatabase, max = MAX_IMPORTS) {
  const wanted = new Map<string, SetRef>()
  for (const reading of readings) {
    const unsure = new Set(reading.uncertain_fields ?? [])
    const set = { year: text(reading.year), set_name: text(reading.set_name) }
    if (!isBaseball(reading.sport) || unsure.has('year') || unsure.has('set_name') || !set.year || !set.set_name) continue
    wanted.set(setKey(set), set)
  }
  if (wanted.size === 0) return
  try {
    const done = await importedSets(supabase, [...wanted.keys()])
    const todo = [...wanted].filter(([key]) => !done.has(key)).map(([, set]) => set).slice(0, max)
    await importSets(supabase, todo)
    for (const set of todo) db.forget(set)
  } catch (err) {
    // A convenience: the readings are saved either way, and a paid lookup can still settle them.
    console.error('Cardpedia lookup skipped', err)
  }
}

/** Neighboring years fetched in one poll; each is a free page of up to a few thousand cards. */
const MAX_NEIGHBORS = 4

/**
 * The year before and after, for baseball cards whose year is in doubt or whose number or player isn't in
 * the set as read: the designs and names repeat, so a year off is the likeliest mistake.
 */
async function importNeighbors(supabase: SupabaseClient, readings: Reading[], db: CardDatabase) {
  const wanted: Reading[] = []
  for (const reading of readings) {
    const doubtful =
      (reading.check?.kind === 'conflict' && reading.check.fields.some((f) => f === 'year' || f === 'set_name')) ||
      reading.uncertain_fields?.includes('year')
    const year = text(reading.year)
    if (!doubtful || !/^\d{4}$/.test(year)) continue
    for (const next of [Number(year) - 1, Number(year) + 1]) {
      wanted.push({ year: String(next), set_name: reading.set_name, sport: reading.sport })
    }
  }
  if (wanted.length) await importNewSets(supabase, wanted, db, MAX_NEIGHBORS)
}

/**
 * The Sets page and the card form: sets to look for. One looked for before is skipped unless `again`
 * or a page is named for it.
 */
async function importRequested(supabase: SupabaseClient, requested: unknown[], again: boolean) {
  const sets = new Map<string, SetRef & { page?: string }>()
  for (const item of requested as Partial<SetRef & { page: string }>[]) {
    const set = { year: text(item?.year), set_name: text(item?.set_name) }
    const page = text(item?.page)
    if (set.year && set.set_name) sets.set(setKey(set), page ? { ...set, page } : set)
  }
  const done = again ? new Set<string>() : await importedSets(supabase, [...sets.keys()])
  const todo = [...sets].filter(([key, set]) => set.page || !done.has(key)).map(([, set]) => set)
  return { results: await importSets(supabase, todo.slice(0, 25)) }
}
