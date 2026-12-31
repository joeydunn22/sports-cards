import { describe, expect, it } from 'vitest'
import { makeCard } from '../../test/makeCard'
import { findLeftovers, planBackup, type StoredFile } from './backupPlan'

const now = Date.parse('2026-12-31T12:00:00Z')
const file = (path: string, created_at = '2026-12-01T00:00:00Z'): StoredFile => ({ path, size: 10, created_at })

describe('findLeftovers', () => {
  it('never lists a photo in use, nor its thumbnail', () => {
    const files = [file('u/a.jpg'), file('u/a-thumb.jpg'), file('u/old.jpg'), file('u/old-thumb.jpg')]
    expect(findLeftovers(files, ['u/a.jpg'], now).map((f) => f.path)).toEqual(['u/old.jpg', 'u/old-thumb.jpg'])
  })

  it('leaves files from the last day alone: their card may still be saving', () => {
    expect(findLeftovers([file('u/new.jpg', '2026-12-31T00:00:00Z')], [], now)).toEqual([])
  })
})

describe('planBackup', () => {
  const card = (id: string) => makeCard({ id, front_image_path: `u/${id}-f.jpg`, back_image_path: `u/${id}-b.jpg` })

  it('puts every photo in exactly one part, within the limit', () => {
    const cards = ['a', 'b', 'c'].map(card)
    const sizes = new Map(cards.flatMap((c) => [[c.front_image_path!, 40], [c.back_image_path!, 40]] as const))
    const parts = planBackup(cards, sizes, 100)
    expect(parts.map((p) => p.length)).toEqual([2, 2, 2])
    expect(new Set(parts.flat().map((p) => p.path)).size).toBe(6)
    expect(new Set(parts.flat().map((p) => p.name)).size).toBe(6)
  })

  it('names photos after their card, safe for any computer', () => {
    const [[photo]] = planBackup([makeCard({ id: 'id1', front_image_path: 'u/x-flat.jpg', serial_number: 3, print_run: 5 })], new Map())
    expect(photo.name).toMatch(/^photos\/[^/\\:*?"<>|]+3-5[^/\\:*?"<>|]* \[id1\] front\.jpg$/)
  })

  it('still makes one part when no card has a photo', () => {
    expect(planBackup([makeCard({ front_image_path: null, back_image_path: null })], new Map())).toEqual([[]])
  })
})
