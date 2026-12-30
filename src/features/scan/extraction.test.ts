import { describe, expect, it } from 'vitest'
import { emptyCardForm } from '../cards/cardSchema'
import {
  asExtraction,
  extractionCost,
  extractionToForm,
  fieldNotes,
  inboxSection,
  needsYouReason,
  readUnnumbered,
} from './extraction'

describe('extractionToForm', () => {
  it('fills the form from the AI reading', () => {
    const values = extractionToForm(
      {
        player: 'Shohei Ohtani',
        year: '2023',
        set_name: 'Topps Finest',
        insert_name: '',
        parallel: 'Red Refractor',
        card_number: '12',
        sport: 'Baseball',
        team: 'Los Angeles Angels',
        is_rookie: false,
        is_auto: false,
        is_relic: false,
        serial_number: 3,
        print_run: 5,
      },
      emptyCardForm,
    )
    expect(values).toMatchObject({
      player: 'Shohei Ohtani',
      set_name: 'Topps Finest',
      parallel: 'Red Refractor',
      serial_number: '3',
      print_run: '5',
    })
  })

  it('keeps fallback values for blank required fields and missing data', () => {
    const fallback = { ...emptyCardForm, sport: 'Baseball', set_name: 'Bowman Chrome' }
    const values = extractionToForm({ player: 'A', sport: ' ', serial_number: null }, fallback)
    expect(values.sport).toBe('Baseball')
    expect(values.set_name).toBe('Bowman Chrome')
    expect(values.serial_number).toBe('')
  })
})

describe('checklist lookup', () => {
  const reading = {
    player: 'Shohei Ohtani',
    set_name: 'Topps Chrome',
    parallel: 'Refractor',
    year: '2023',
    inferred_fields: ['year', 'set_name'],
    uncertain_fields: ['set_name', 'parallel'],
  }
  const lookup = {
    fields: { ...reading, set_name: 'Topps Finest' },
    changed: ['set_name'],
    confirmed: ['set_name', 'year'],
    still_uncertain: ['parallel'],
  }

  it('fills the form with what the search settled', () => {
    expect(extractionToForm({ ...reading, lookup }, emptyCardForm).set_name).toBe('Topps Finest')
  })

  it('notes corrections and what is still open, and drops notes the search confirmed', () => {
    const notes = fieldNotes({ ...reading, lookup })
    expect(notes.set_name).toBe('Corrected by the checklist search (first read as “Topps Chrome”).')
    expect(notes.parallel).toMatch(/didn’t settle/)
    expect(notes.year).toBeUndefined()
  })

  it('keeps the first reading’s notes when the search failed', () => {
    const notes = fieldNotes({ ...reading, lookup: { error: 'The checklist search didn’t finish.' } })
    expect(notes.parallel).toMatch(/isn’t sure/)
  })

  it('adds the search to the cost', () => {
    const usage = { input_tokens: 1_000_000, output_tokens: 0 }
    const cost = extractionCost({
      model: 'claude-sonnet-5-5',
      usage,
      lookup: { model: 'claude-sonnet-5-5', usage, searches: 2 },
    })
    expect(cost?.dollars).toBeCloseTo(1 + 1 + 0.02)
  })
})

describe('fieldNotes', () => {
  it('flags guessed and uncertain fields', () => {
    const notes = fieldNotes({ inferred_fields: ['year'], uncertain_fields: ['parallel'] })
    expect(notes.year).toMatch(/guessed/)
    expect(notes.parallel).toMatch(/isn’t sure/)
  })
})

describe('inboxSection', () => {
  const scan = (status: string, extraction: object | null = {}) => ({ status, extraction: extraction as never })

  it('sorts cards by what they need', () => {
    expect(inboxSection(scan('pending', null))).toBe('unread')
    expect(inboxSection(scan('looking_up'))).toBe('reading')
    expect(inboxSection(scan('ready', { triage: 'ready' }))).toBe('ready')
    expect(inboxSection(scan('ready', { triage: 'lookup', lookup: { still_uncertain: ['parallel'] } }))).toBe('ready')
  })

  it('sends unsettled cards to the collector, not back to the search', () => {
    expect(inboxSection(scan('failed', null))).toBe('needs-you')
    expect(inboxSection(scan('ready', { triage: 'retake', retake: 'Glare' }))).toBe('needs-you')
    expect(inboxSection(scan('ready', { triage: 'unidentified' }))).toBe('needs-you')
    const open = scan('ready', { triage: 'lookup', lookup: { still_uncertain: ['set_name', 'year'] } })
    expect(inboxSection(open)).toBe('needs-you')
    expect(needsYouReason(open)).toBe('Checklist didn’t settle: Set, Year')
  })
})

describe('checklist check', () => {
  const conflict = { kind: 'conflict' as const, fields: ['player', 'card_number'], note: '#1 is Shohei Ohtani, not Mike Trout.' }
  const scan = (extraction: object) => ({ status: 'ready', extraction: extraction as never })

  it('sends a card that doesn’t match its checklist to the collector, with the reason', () => {
    const open = scan({ triage: 'lookup', check: conflict })
    expect(inboxSection(open)).toBe('needs-you')
    expect(needsYouReason(open)).toBe(conflict.note)
    expect(fieldNotes({ check: conflict }).card_number).toMatch(/Doesn’t match/)
  })

  it('goes by the second look once there is one', () => {
    const lookup = { fields: { player: 'Shohei Ohtani' }, still_uncertain: [], check: null }
    expect(inboxSection(scan({ triage: 'lookup', check: conflict, lookup }))).toBe('ready')
    expect(inboxSection(scan({ triage: 'lookup', lookup: { ...lookup, check: conflict } }))).toBe('needs-you')
    expect(inboxSection(scan({ triage: 'lookup', check: conflict, lookup: { error: 'Failed.' } }))).toBe('needs-you')
  })

  it('leaves an unlisted parallel in Ready with a note', () => {
    const check = { ...conflict, fields: ['parallel'] }
    expect(inboxSection(scan({ triage: 'ready', check }))).toBe('ready')
    expect(fieldNotes({ check }).parallel).toBe(conflict.note)
  })

  it('drops the guess warning once the checklist confirmed the card', () => {
    const check = { kind: 'confirmed' as const, fields: ['year', 'set_name'], note: '' }
    expect(fieldNotes({ inferred_fields: ['year'], check }).year).toBeUndefined()
  })
})

describe('CardSight', () => {
  const note = 'CardSight says this is 2022 Topps Chrome #44 Julio Rodríguez.'
  const cardsight = { kind: 'differs' as const, fields: ['year', 'card_number'], note }
  const check = { kind: 'conflict' as const, by: 'cardsight' as const, fields: cardsight.fields, note }

  it('sends an open disagreement to the collector, with what it says', () => {
    const scan = { status: 'ready', extraction: { triage: 'lookup', check, cardsight } as never }
    expect(inboxSection(scan)).toBe('needs-you')
    expect(needsYouReason(scan)).toBe(note)
    expect(fieldNotes({ check, cardsight }).year).toMatch(/CardSight sees a different card/)
  })

  it('keeps an amber note where a source overruled it', () => {
    const lookup = { fields: {}, confirmed: ['year', 'card_number'], still_uncertain: [], check: null }
    const e = { triage: 'lookup' as const, check, cardsight, lookup }
    expect(inboxSection({ status: 'ready', extraction: e as never })).toBe('ready')
    expect(fieldNotes(e).year).toBe(note)
  })
})

describe('photos that hide something', () => {
  const scan = (extraction: object) => ({ status: 'ready', extraction: extraction as never })
  const glare = { retake: 'Glare.', triage: 'lookup', uncertain_fields: ['set_name'] }

  it('names what to fill in, and is ready once the second look made up for it', () => {
    const serial = scan({ ...glare, triage: 'retake', uncertain_fields: ['serial_number'] })
    expect(needsYouReason(serial)).toBe('Hard to see: Serial')
    expect(inboxSection(scan({ ...glare, lookup: { fields: {}, still_uncertain: [] } }))).toBe('ready')
    expect(inboxSection(scan({ ...glare, lookup: { fields: {}, still_uncertain: ['print_run'] } }))).toBe('needs-you')
  })
})

describe('extractionCost', () => {
  it('prices a Sonnet batch request', () => {
    const cost = extractionCost({
      model: 'claude-sonnet-5-5',
      usage: { input_tokens: 4000, output_tokens: 1000, cache_read_input_tokens: 2000 },
    })
    // (4000 + 200) * $1/M + 1000 * $5/M
    expect(cost?.dollars).toBeCloseTo(0.0092)
    expect(cost?.model).toBe('Sonnet 5.5')
  })

  it('returns null without usage', () => {
    expect(extractionCost({})).toBeNull()
  })
})

describe('asExtraction', () => {
  it('accepts objects only', () => {
    expect(asExtraction(null)).toBeNull()
    expect(asExtraction([1])).toBeNull()
    expect(asExtraction({ player: 'A' })).toEqual({ player: 'A' })
  })
})

describe('readUnnumbered', () => {
  it('is true only when the AI found no serial number and had no doubt about it', () => {
    expect(readUnnumbered({ serial_number: null, print_run: null })).toBe(true)
    expect(readUnnumbered({ serial_number: 4, print_run: 5 })).toBe(false)
    expect(readUnnumbered({ print_run: null, uncertain_fields: ['print_run'] })).toBe(false)
    expect(readUnnumbered({})).toBe(false)
    // The checklist search's answer wins.
    expect(readUnnumbered({ print_run: null, lookup: { fields: { print_run: 99 } } })).toBe(false)
  })
})

describe('a relic named as one', () => {
  const trout = { player: 'Mike Trout', insert_name: 'Triple Patches', is_relic: false, uncertain_fields: ['is_relic'] }

  it('is not questioned when the name says it holds memorabilia', () => {
    expect(extractionToForm(trout, emptyCardForm).is_relic).toBe(true)
    expect(fieldNotes(trout).is_relic).toBeUndefined()
    expect(fieldNotes({ ...trout, uncertain_fields: [], inferred_fields: ['is_relic'] }).is_relic).toBeUndefined()
  })

  it('is not questioned after a second look either, and other doubts stay', () => {
    const lookup = { fields: { ...trout }, still_uncertain: ['is_relic', 'parallel'] }
    const notes = fieldNotes({ ...trout, lookup })
    expect(notes.is_relic).toBeUndefined()
    expect(notes.parallel).toMatch(/didn’t settle/)
  })

  it('keeps the doubt when the name does not settle it', () => {
    for (const insert_name of ['Future Stars', 'Jersey Numbers', 'Commemorative Patch']) {
      expect(fieldNotes({ ...trout, insert_name }).is_relic).toBeDefined()
      expect(extractionToForm({ ...trout, insert_name }, emptyCardForm).is_relic).toBe(false)
    }
  })

  it('leaves an answer the AI was sure of alone', () => {
    expect(extractionToForm({ ...trout, uncertain_fields: [] }, emptyCardForm).is_relic).toBe(false)
  })
})

describe('a graded card', () => {
  const slab = { player: 'Yordan Alvarez', is_graded: true, grade_company: 'PSA', grade: '10', cert_number: '48804668' }

  it('comes up for review with Graded on and its label filled in', () => {
    expect(extractionToForm(slab, emptyCardForm)).toMatchObject({
      is_graded: true,
      grade_company: 'PSA',
      grade: '10',
      cert_number: '48804668',
    })
  })

  it('stays graded when a second look only returns the other fields', () => {
    const form = extractionToForm({ ...slab, lookup: { fields: { player: 'Yordan Alvarez' } } }, emptyCardForm)
    expect(form).toMatchObject({ is_graded: true, cert_number: '48804668' })
  })

  it('flags a cert number that was hard to read, without holding the card back', () => {
    const e = { ...slab, uncertain_fields: ['cert_number'] }
    expect(fieldNotes(e).cert_number).toMatch(/isn’t sure/)
    expect(inboxSection({ status: 'ready', extraction: { ...e, triage: 'ready' } })).toBe('ready')
  })

  it('leaves an ungraded card without grading details', () => {
    const raw = { is_graded: false, grade_company: '', grade: '', cert_number: '' }
    expect(extractionToForm(raw, emptyCardForm)).toMatchObject({ is_graded: false, grade_company: '', cert_number: '' })
  })
})

describe('a short print', () => {
  const reading = { player: 'Aaron Judge', is_rookie: false }

  it('fills Variation from the code on the back, and says so', () => {
    const e = { ...reading, back: { kind: 'variation' as const, code: '104560', name: 'SP Image Variation', note: 'From the code on the back.' } }
    expect(extractionToForm(e, emptyCardForm).variation).toBe('SP Image Variation')
    expect(fieldNotes(e).variation).toMatch(/code on the back/)
  })

  it('only asks for a look when the code or the photo leaves a doubt', () => {
    const maybe = { ...reading, back: { kind: 'maybe' as const, code: '104568', note: 'Could be an SP.' } }
    const hint = { ...reading, variation_hint: 'He is in street clothes.' }
    for (const e of [maybe, hint]) {
      expect(extractionToForm(e, emptyCardForm).variation).toBe('')
      expect(fieldNotes(e).variation).toBeTruthy()
    }
  })

  it('trusts the regular card’s code over an unusual photo', () => {
    const e = { ...reading, variation_hint: 'In the dugout.', back: { kind: 'regular' as const, code: '104426', note: 'Not a short print.' } }
    expect(fieldNotes(e).variation).toBeUndefined()
  })
})
