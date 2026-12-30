import { beforeEach, describe, expect, it } from 'vitest'
import type { Outline } from '../../lib/cardFinder'
import { guessShotOrder, orderAcross, pairShots, rememberUploaded, shotKey, sortShots, uploadedShots } from './bulkPhotos'

const outline = (i: number): Outline => {
  const [x, y] = [0.1 + (i % 3) * 0.3, 0.1 + Math.floor(i / 3) * 0.3]
  const quad: Outline['quad'] = [{ x, y }, { x: x + 0.15, y }, { x: x + 0.15, y: y + 0.2 }, { x, y: y + 0.2 }]
  return { quad, holder: quad }
}
const NO_PIXELS = { width: 1, height: 1, data: new Uint8ClampedArray(4) }
/** `a9` is photo a with 9 cards in it; `a9f` and `a9b` look like fronts and backs. */
const photos = (...specs: string[]) =>
  specs.map((s) => ({
    id: s[0],
    width: 1000,
    height: 1000,
    outlines: Array.from({ length: Number(s[1]) }, (_, i) => outline(i)),
    look: { small: NO_PIXELS, print: s[2] ? (s[2] === 'f' ? 0.4 : 0.7) : null },
  }))
const pairs = (sheets: ReturnType<typeof pairShots>) => sheets.map((s) => s.front.id + (s.back?.id ?? '-'))
const shot = (name: string, takenAt: string | null = null) => ({ name, takenAt })

describe('sortShots', () => {
  it('goes by the time in the photos, however they were picked', () => {
    const { photos, by } = sortShots([
      shot('IMG_0001.jpeg', '2026:12:30 10:00:09.500'),
      shot('IMG_9999.jpeg', '2026:12:30 10:00:09.100'),
      shot('IMG_9998.jpeg', '2026:12:30 09:59:00.000'),
    ])
    expect(by).toBe('time')
    expect(photos.map((p) => p.name)).toEqual(['IMG_9998.jpeg', 'IMG_9999.jpeg', 'IMG_0001.jpeg'])
  })

  it('falls back to the file numbers, then to the order picked', () => {
    expect(sortShots([shot('IMG_1010.jpeg'), shot('IMG_999.jpeg', '2026:12:30 10:00:00')])).toMatchObject({
      by: 'name',
      photos: [{ name: 'IMG_999.jpeg' }, { name: 'IMG_1010.jpeg' }],
    })
    expect(sortShots([shot('image.jpg'), shot('image.jpg')]).by).toBe('picked')
  })
})

describe('pairShots', () => {
  it('pairs front, back, front, back', () => {
    const sheets = pairShots(photos('a9', 'b9', 'c4', 'd4'), 'alternate')
    expect(pairs(sheets)).toEqual(['ab', 'cd'])
    expect(sheets.every((s) => s.issue === null)).toBe(true)
  })

  it('pairs all fronts with all backs', () => {
    expect(pairs(pairShots(photos('a9', 'b4', 'c9', 'd4'), 'halves'))).toEqual(['ac', 'bd'])
  })

  it('leaves a front without a back alone and keeps the rest in step', () => {
    expect(pairs(pairShots(photos('a9', 'b9', 'c4', 'd2', 'e2'), 'alternate', new Set(['c'])))).toEqual(['ab', 'c-', 'de'])
    expect(pairs(pairShots(photos('a9', 'b4', 'c2', 'd9', 'e2'), 'halves', new Set(['b'])))).toEqual(['ad', 'b-', 'ce'])
  })

  it('swaps a pair whose back was shot first', () => {
    expect(pairs(pairShots(photos('a9', 'b9'), 'alternate', new Set(), new Set(['a:b'])))).toEqual(['ba'])
  })

  it('puts the fronts first whichever side was shot first', () => {
    expect(pairs(pairShots(photos('a9b', 'b9f', 'c9f', 'd9b'), 'alternate'))).toEqual(['ba', 'cd'])
    expect(pairs(pairShots(photos('a9b', 'b9f'), 'alternate', new Set(), new Set(['a:b'])))).toEqual(['ab'])
  })

  it('keeps the other pairs in step round a stray or repeated shot', () => {
    expect(pairs(pairShots(photos('a6', 'b6', 'x1', 'c5', 'd5', 'e2', 'f2'), 'alternate'))).toEqual(['ab', 'x-', 'cd', 'ef'])
    expect(pairs(pairShots(photos('a9f', 'b9f', 'c9b', 'd9f', 'e9b'), 'alternate'))).toEqual(['a-', 'bc', 'de'])
  })

  it('says what is wrong with a pair', () => {
    const issues = pairShots(photos('a9', 'b8', 'c0', 'd3', 'e1'), 'alternate').map((s) => s.issue)
    expect(issues[0]).toMatch('9 fronts but 8 backs')
    expect(issues[1]).toMatch('No cards found')
    expect(issues[2]).toMatch('missing')
    expect(pairShots(photos('a9', 'b9'), 'fronts').map((s) => s.issue)).toEqual([null, null])
  })
})

describe('guessShotOrder', () => {
  it('goes by which pairs have the same number of cards', () => {
    expect(guessShotOrder(photos('a9', 'b9', 'c4', 'd4'))).toBe('alternate')
    expect(guessShotOrder(photos('a9', 'b4', 'c9', 'd4'))).toBe('halves')
    expect(guessShotOrder(photos('a9', 'b9', 'c9', 'd9'))).toBe('alternate')
    expect(guessShotOrder(photos('a9f', 'b9f', 'c9b', 'd9b'))).toBe('halves')
  })
})

describe('orderAcross', () => {
  it('numbers the backs on from photo to photo', () => {
    expect(orderAcross(photos('a4', 'b2'), photos('c4', 'd2'))).toEqual([0, 1, 2, 3, 4, 5])
    expect(orderAcross(photos('a4', 'b2'), photos('c6'))).toEqual([0, 1, 2, 3, 4, 5])
  })
})

describe('photos already uploaded', () => {
  beforeEach(() => localStorage.clear())

  it('are recognized when picked again', () => {
    rememberUploaded([shotKey(shot('IMG_1.jpeg', '2026:12:30 10:00:00.123'), 5)])
    expect(uploadedShots().has(shotKey(shot('image.jpg', '2026:12:30 10:00:00.123'), 7))).toBe(true)
    expect(uploadedShots().has(shotKey(shot('IMG_1.jpeg', '2026:12:30 10:00:00.124'), 5))).toBe(false)
  })
})
