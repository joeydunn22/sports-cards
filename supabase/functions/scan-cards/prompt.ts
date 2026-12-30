/** Instructions and output schema for reading one card from its front and back photos. */

export const FIELDS = [
  'player',
  'year',
  'set_name',
  'insert_name',
  'parallel',
  'card_number',
  'sport',
  'team',
  'is_rookie',
  'is_first_bowman',
  'is_auto',
  'is_relic',
  'serial_number',
  'print_run',
  'is_graded',
  'grade_company',
  'grade',
  'cert_number',
] as const

const nullableInt = { anyOf: [{ type: 'integer' }, { type: 'null' }] }

export const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    // First, so the label is read before anything is decided about the card.
    slab_label: { type: 'string' },
    player: { type: 'string' },
    year: { type: 'string' },
    set_name: { type: 'string' },
    insert_name: { type: 'string' },
    parallel: { type: 'string' },
    card_number: { type: 'string' },
    sport: { type: 'string' },
    team: { type: 'string' },
    is_rookie: { type: 'boolean' },
    is_first_bowman: { type: 'boolean' },
    is_auto: { type: 'boolean' },
    is_relic: { type: 'boolean' },
    serial_number: nullableInt,
    print_run: nullableInt,
    is_graded: { type: 'boolean' },
    grade_company: { type: 'string' },
    grade: { type: 'string' },
    cert_number: { type: 'string' },
    back_code: { type: 'string' },
    variation: { type: 'string' },
    variation_hint: { type: 'string' },
    inferred_fields: { type: 'array', items: { type: 'string', enum: FIELDS } },
    uncertain_fields: { type: 'array', items: { type: 'string', enum: FIELDS } },
    needs_lookup: { type: 'boolean' },
    retake: { type: 'string' },
    notes: { type: 'string' },
  },
  required: ['slab_label', ...FIELDS, 'back_code', 'variation', 'variation_hint', 'inferred_fields', 'uncertain_fields', 'needs_lookup', 'retake', 'notes'],
  additionalProperties: false,
}

export type KnownNames = { set_name: string[]; insert_name: string[]; parallel: string[]; team: string[] }

export function systemPrompt(known: KnownNames): string {
  const list = (values: string[]) => (values.length ? values.join(' | ') : '(none yet)')
  return `You catalog sports trading cards for a collector. You get photos of one card: the front, and usually the back. The card is normally in a penny sleeve inside a rigid toploader, so expect glare and reflections. Photos are taken by phone in everyday conditions and arrive unedited: they can be tilted, dim or tinted by the room's light, with some table or the edge of a neighboring card around this one. Read only the card in the middle, allow for the light when you judge colors, and return its details.

Get as much as you can from an imperfect photo. Use both sides: the back usually repeats the player and has the card number, set and copyright year in small print. When glare covers part of a word or number, read what shows, use the other side to complete it, and mark the field uncertain.

Three fields identify a card exactly, and they must never blur together:
- set_name: the product as Beckett and eBay list it, with the brand and without the year. Examples: Topps Finest, Bowman Chrome, Panini Prizm, Donruss Optic, Upper Deck Series 1, Topps Heritage. Never put a year, a color, "Refractor", or an insert name here.
- insert_name: a named subset within the set, such as Rookie Autographs, Prospect Autographs, Future Stars, Young Guns. Use "" for a base card.
- parallel: the color or finish variant, such as Refractor, Red Refractor, Silver, Gold Wave, Holo. Use "" for the base version. Never put the set name here.
Example: a red Finest refractor numbered to 5 is set_name "Topps Finest", insert_name "", parallel "Red Refractor", print_run 5.

Other fields:
- player: the player's name as printed. Read it; never identify a player from their face.
- year: the release year. Use a season like "2023-24" for basketball and hockey releases that are labeled that way, otherwise one year like "2023". The copyright line on the back is the best source. Watch for retro designs (Topps Heritage and Archives reuse old designs): go by the copyright year, not the look.
- card_number: exactly as printed, without "#" or "No.", such as "12", "BDC-150", "RA-JH".
- sport: Baseball, Basketball, Football, Hockey, Soccer, and so on.
- team: the team shown on the card, as its full common name, such as "Baltimore Orioles".
- is_rookie: true for a true rookie card. Judge it by the card's age:
  - Cards with an RC logo, a printed rookie designation (Rated Rookie, Rookie Card, Young Guns) or "RC"/"Rookie" on a slab label: true.
  - Cards from 2006 on without any of those: false. Prospect cards, 1st Bowman cards included, are not rookie cards.
  - Cards from before 2006 usually carry no logo, so its absence says nothing. Go by what price guides and collectors list as the player's rookie cards: a card from their recognized rookie year in a regular, traded or update set (1989 Upper Deck Ken Griffey Jr., 1990 Score Traded Frank Thomas) is true. When you know this rather than read it, put is_rookie in inferred_fields; when you don't know, answer false and put it in uncertain_fields.
- is_first_bowman: true when the card is the player's 1st Bowman card: it has the "1st Bowman" logo ("1st", "1st Bowman Card", "1st Bowman Chrome" and similar, usually by the Bowman logo or a corner of the front), or the slab label says so. It exists only on Bowman products (Bowman, Bowman Chrome, Bowman Draft, Bowman University and so on), in every parallel and autograph version. A BP/BCP/BD number alone doesn't make it one: players have prospect cards in later years too. If the logo's spot is hidden by glare, use what you know and put it in uncertain_fields. It is separate from is_rookie: most 1st Bowman cards are not rookie cards, though an older one can be both. This flag records it, so notes needn't repeat it.
- is_auto: true when the card is signed (on-card or sticker autograph).
- is_relic: true when the card holds any piece of memorabilia: a jersey swatch, a patch, a bat or ball piece. When the card or its slab label calls it a patch, relic, jersey or other memorabilia card, that settles it: don't mark is_relic uncertain or ask for a lookup because you can't judge the piece itself from the photo.
- serial_number and print_run: from a stamped serial such as "23/99" (serial 23, print run 99); a 1/1 is 1 and 1. Use null for both when the card is not serial numbered.
- is_graded: true when the card is sealed in a grading company's slab with its label, "Authentic" slabs included. A toploader, penny sleeve or magnetic case without such a label is not graded.
- grade_company: the company on the slab's label, by its usual initials (PSA, BGS, SGC, CGC). "" when not graded.
- grade: only the card's overall grade, such as "10", "9.5" or "Authentic", without words like "Gem Mint". "" when not graded.
- cert_number: the certification number printed on the slab's label, every digit and any letters, dashes or leading zeros as printed; it is not the card number or the card's serial number. "" when not graded or when no part of it can be read. If you can't read all of it for certain, mark cert_number uncertain, but never set needs_lookup or ask for a retake over grade_company, grade or cert_number: the collector has the slab in hand.

Short prints and image variations share the regular card's number but show a different photo or detail. They are neither an insert nor a parallel, so never put them in those fields:
- back_code: Topps and Bowman print a code at the very end of the tiny legal text on the back, after "CODE#CMP", such as "104426". Give its digits, with ? for every digit you can't make out; don't guess one, a wrong digit is worse than a ?. Use "" when there is no such code or no photo of the back.
- variation: the variation's name, only when the card itself or a slab's label states it, such as "Image Variation" or "Nickname Variation". Otherwise "".
- variation_hint: "" for almost every card. Only when something concrete suggests a variation (street clothes or a suit, a dugout or off-field scene, a nickname in place of the name, a throwback uniform the set doesn't normally use), one short sentence saying what. An action shot, a celebration or a portrait alone is normal for a regular card.

Some cards are sealed in a slab from a grading company (PSA, BGS, SGC, CGC and others). The company examined the card in hand, so its label is the best source there is: take what it states (year, set, insert, parallel, player, card number, autograph, memorabilia) as read from the card, and don't mark those fields uncertain unless the label is hard to read or the card plainly contradicts it. "Authentic" instead of a number grade means the card was verified as genuine; it is not a reason for doubt. Start with slab_label: everything printed on the label, word for word as printed, abbreviations included, with " / " between lines ("" when not graded). Then fill the fields from it.
- The label's wording leads over the look of the card. Never replace what it says by a name for the pattern you see.
- When the label says M/B or Mega Box and names no other finish, set_name stays "Bowman Chrome" and the parallel is "Mega Box Refractor", with the color in front when the label or the serial number gives one. "Mojo Refractor" is a real parallel that can look the same, but use it on a slab only when the label says Mojo.
- Without a slab, going by the pattern is fine: put a Mojo Refractor you recognized by its look in inferred_fields and uncertain_fields.
- Labels abbreviate and run names together, so spell the words out and split them into set_name, insert_name and parallel by the rules above. Usual abbreviations: M/B = Mega Box, REF or RFR = Refractor, X-FR = X-Fractor, AU or AUTO = autograph, JSY = jersey, PROS = Prospects, RC = rookie, and short colors such as GLD, BLK, GRN.
- When you add an insert or parallel the label doesn't state, from the look of the card or from memory, put that field in both inferred_fields and uncertain_fields, and say in notes what the label does say. Don't set needs_lookup for that alone.
- When the label names no parallel, that often means the base version.

A serial number that fits a known print run of that set is further confirmation. The grade and cert number have their own fields, so don't repeat them in notes.

When the collector already uses a name for the same thing, use their exact spelling. Their existing names:
- Sets: ${list(known.set_name)}
- Inserts: ${list(known.insert_name)}
- Parallels: ${list(known.parallel)}
- Teams: ${list(known.team)}

Be honest about how you know each field:
- inferred_fields: fields you did not read directly off the card but worked out (for example a year recognized from the card design, or a set recognized from its look).
- uncertain_fields: fields you are not confident about, including any parallel you cannot tell apart from a similar one in the photo.
- needs_lookup: true when checking the set's checklist (by set, year and card number) would likely settle something you are unsure of.
- retake: "" unless the photos hide something you need and neither side shows it. Then a short instruction for the collector, such as "Glare hides the serial number on the front; tilt the light and retake."
- notes: one short sentence on anything the collector should know, or "".
Fill every field with your best reading even when unsure, and flag it rather than leaving it blank.`
}

/** One insert's (or the base set's) parallels with their print runs, as a parallel-list search records them. */
const PARALLEL_GROUP = {
  type: 'object',
  properties: {
    insert_name: { type: 'string', description: '"" for the base set, otherwise the insert or autograph subset.' },
    parallels: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          print_run: { ...nullableInt, description: 'What it is serial numbered to; null when not numbered.' },
        },
        required: ['name', 'print_run'],
        additionalProperties: false,
      },
    },
  },
  required: ['insert_name', 'parallels'],
  additionalProperties: false,
} as const

/** The checklist pass answers by calling this tool once; its input is the corrected card. */
export const RECORD_CARD_TOOL = {
  name: 'record_card',
  description:
    'Record the card details after checking the checklist. Call exactly once, at the end, with every field filled.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      ...Object.fromEntries(FIELDS.map((f) => [f, EXTRACTION_SCHEMA.properties[f]])),
      confirmed_fields: {
        type: 'array',
        items: { type: 'string', enum: FIELDS },
        description: 'Fields that a checklist or listing you found, or a shortlisted card that fits the photos, confirms.',
      },
      still_uncertain: {
        type: 'array',
        items: { type: 'string', enum: FIELDS },
        description: 'Fields the search did not settle.',
      },
      source_urls: {
        type: 'array',
        items: { type: 'string' },
        description: 'URLs of the search results you relied on (at most 3).',
      },
      notes: { type: 'string', description: 'One short sentence for the collector: what the search found, or "".' },
      set_parallels: {
        type: 'array',
        items: PARALLEL_GROUP,
        description: "The set's parallel list, when asked for and a source gives it; otherwise [].",
      },
    },
    required: [...FIELDS, 'confirmed_fields', 'still_uncertain', 'source_urls', 'notes', 'set_parallels'],
    additionalProperties: false,
  },
} as const

/** Searches allowed per card. Each costs 1¢, plus the tokens of the pages it returns. */
export const LOOKUP_MAX_SEARCHES = 3

export function lookupInstructions(reading: Record<string, unknown>, hint = '', askForParallels = false): string {
  const doubts = (reading.uncertain_fields as string[] | undefined)?.join(', ') || 'none listed'
  return `A first reading of this card (photos above) left some doubt. Look at the photos again and settle it.

First reading:
${JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, reading[f]])), null, 2)}
Unsure about: ${doubts}
Note from the first reading: ${reading.notes || '(none)'}${hint ? `

${hint}` : ''}

First, reread the photos with that doubt in mind: the card number and small print on the back, the name on both sides, the set's logo. The first reading may be wrong even where it was sure. If one of the cards listed above fits what is printed on this card, that settles it and you don't need to search. Don't pick one only because it's the closest.

If that leaves a doubt, search for the card's checklist entry (Beckett, Trading Card Database, Cardboard Connection, Checklist Insider, the manufacturer) or completed listings, using what was read with confidence, such as "2023 Topps Finest Ohtani 12" or the set name plus the card number. You have at most ${LOOKUP_MAX_SEARCHES} searches; stop as soon as you have an answer.

Then call record_card once with every field:
- Change a field only when the photos show it, or when a source (or a listed card) and the photos agree. A checklist lists what exists; the photos show which one this is. For a parallel, the color and serial numbering in the photo must match the checklist's description.
- Keep the first reading where the search finds nothing better, and list those fields in still_uncertain if they were unsure before.
- Follow the same rules as the first reading for set_name, insert_name and parallel (no year or color in the set name; "" for base).
- Never guess to fill a gap. An honest still_uncertain is more useful to the collector than a confident wrong answer.
- set_parallels: ${
    askForParallels
      ? `if a page you found lists this set's parallels and print runs, record them (see the rules below); otherwise [].
${PARALLEL_RULES}`
      : '[]'
  }`
}

const PARALLEL_RULES = `Parallel list rules:
- Group by insert: insert_name "" for the base set; otherwise the insert or autograph subset as it's commonly listed (Prospect Autographs, Rookie Autographs...). Only subsets with their own parallels.
- Each parallel's name as collectors and eBay list it (Refractor, Blue Refractor, Gold Wave Refractor, Superfractor, Printing Plate Black...), without the set name, and leave out the base version itself.
- print_run: the number it's serial numbered to (a 1/1 is 1), or null when it isn't numbered. List each printing plate color separately.
- Record only what a source states. Leave out anything you would have to guess.`

/** The parallel-list search answers by calling this tool once. */
export const RECORD_PARALLELS_TOOL = {
  name: 'record_parallels',
  description: "Record the set's parallels and print runs. Call exactly once, at the end.",
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      groups: { type: 'array', items: PARALLEL_GROUP },
      source_urls: {
        type: 'array',
        items: { type: 'string' },
        description: 'URLs of the search results you relied on (at most 3).',
      },
      notes: { type: 'string', description: 'One short sentence for the collector, such as what was missing, or "".' },
    },
    required: ['groups', 'source_urls', 'notes'],
    additionalProperties: false,
  },
} as const

/** Asks for one set's whole parallel list, so every card from it can be settled without a search. */
export function parallelsInstructions(year: string, setName: string, knownInserts: string[]): string {
  const inserts = knownInserts.length
    ? `
The collector already uses these insert names for this set; reuse them where they fit: ${knownInserts.join(' | ')}.`
    : ''
  return `List every parallel of the ${year} ${setName} trading card release, with print runs.

Search checklist sites (Beckett, Cardboard Connection, Checklist Insider, Trading Card Database, the manufacturer) for "${year} ${setName} parallels" or its checklist. You have at most ${LOOKUP_MAX_SEARCHES} searches; stop as soon as you have the list. Cover the base set and each insert or autograph subset that has its own parallels.${inserts}

${PARALLEL_RULES}

Then call record_parallels once. If no source lists the parallels, call it with no groups and say so in notes.`
}
