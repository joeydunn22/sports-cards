import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeCard } from '../../test/makeCard'
import { touchUpQueue, useTouchUpBatch } from './useTouchUpBatch'

const touchUp = vi.hoisted(() => vi.fn())
const backTurn = vi.hoisted(() => vi.fn(() => 0))

vi.mock('../../lib/printRun', () => ({ savedBackTurn: backTurn }))
vi.mock('../../hooks/usePhotos', () => ({ downloadPhoto: async () => new Blob(['x']) }))
vi.mock('../../lib/backgroundTouchUp', () => ({ touchUpInBackground: touchUp }))
vi.mock('../../lib/photos', () => ({
  drawPixels: () => ({}),
  finishPhoto: async () => ({ photo: { blob: new Blob(['y']), ext: 'webp' }, thumb: { blob: new Blob(['z']), ext: 'webp' }, flat: true }),
  imagePixels: () => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) }),
  isAutoPhoto: (path: string) => path.includes('-auto'),
  isFlatPhoto: (path: string) => path.includes('-flat'),
  isGlarePhoto: (path: string) => path.includes('-glare'),
  loadImage: async () => ({}),
  PHOTO_MAX_EDGE: 1600,
  UPRIGHT_SINCE: Date.parse('2026-12-30T19:50:00Z'),
}))

const withPhoto = (id: string) => makeCard({ id, front_image_path: `u/${id}-front.webp`, back_image_path: null })

beforeEach(() => {
  touchUp.mockReset()
  touchUp.mockImplementation(async (pixels) => ({ pixels, changes: ['lighting'] }))
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
})

describe('useTouchUpBatch', () => {
  it('shows a batch, gets the next one ready behind it, and shows that one without redoing it', async () => {
    const [a, b, c] = ['a', 'b', 'c'].map(withPhoto)
    const { result } = renderHook(() => useTouchUpBatch())

    await act(() => result.current.load([a, b], [c]))
    expect(result.current.batch?.changed.map((r) => r.card.id)).toEqual(['a', 'b'])
    await waitFor(() => expect(touchUp).toHaveBeenCalledTimes(3)) // c, in the background

    await act(() => result.current.load([c], []))
    expect(result.current.progress).toBeNull()
    expect(result.current.batch?.changed.map((r) => r.card.id)).toEqual(['c'])
    expect(touchUp).toHaveBeenCalledTimes(3)
    expect(URL.revokeObjectURL).toHaveBeenCalled() // the first batch's photos were let go
  })

  it('passes over a card whose photo fails, and lists cards with nothing to change as unchanged', async () => {
    const [a, b] = ['a', 'b'].map(withPhoto)
    touchUp.mockImplementationOnce(async () => {
      throw new Error('decode failed')
    })
    touchUp.mockImplementationOnce(async (pixels) => ({ pixels, changes: [] }))
    const { result } = renderHook(() => useTouchUpBatch())
    await act(() => result.current.load([a, b], []))
    expect(result.current.batch).toMatchObject({ changed: [], failed: [{ id: 'a' }] })
  })

  it('does not straighten a photo that was straightened at capture', async () => {
    const card = makeCard({ id: 'f', front_image_path: 'u/f-front-flat.webp', back_image_path: null })
    const { result } = renderHook(() => useTouchUpBatch())
    await act(() => result.current.load([card], []))
    expect(touchUp).toHaveBeenCalledWith(expect.anything(), { flat: true, maxEdge: 1600 })
  })

  it('marks a photo with glare over the card even when nothing else changes', async () => {
    touchUp.mockImplementation(async (pixels) => ({ pixels, changes: [], glare: true }))
    const marked = makeCard({ id: 'm', front_image_path: 'u/m-front-flat-glare.webp', back_image_path: null })
    const { result } = renderHook(() => useTouchUpBatch())
    await act(() => result.current.load([withPhoto('a'), marked], []))
    expect(result.current.batch?.changed).toEqual([])
    expect(result.current.batch?.flagged).toMatchObject([{ card: { id: 'a' }, side: 'front', crop: { glare: true, photo: { ext: 'webp' } } }])
  })
})

describe('turning backs', () => {
  it('only turns a photo that was touched up when it was taken, and turns it further by hand', async () => {
    backTurn.mockReturnValueOnce(3)
    const card = makeCard({ id: 'b', front_image_path: 'u/b-front-flat-auto.jpg', back_image_path: 'u/b-back-flat-auto.jpg' })
    const { result } = renderHook(() => useTouchUpBatch())
    await act(() => result.current.load([card], []))
    expect(touchUp).not.toHaveBeenCalled()
    const { sides } = result.current.batch!.changed[0]
    expect(sides).toMatchObject([{ side: 'back', changes: ['turned'] }])
    await act(() => result.current.turn('b', 'back'))
    expect(result.current.batch!.changed[0].sides[0].crop).not.toBe(sides[0].crop)
  })
})

describe('touchUpQueue', () => {
  it('takes cards with a back once more, from before backs were turned upright', () => {
    const checked = (id: string, at: string, back: string | null) => ({ ...withPhoto(id), back_image_path: back, photos_checked_at: at })
    const cards = [
      checked('before', '2026-12-30T19:20:00+00:00', 'u/a-back-flat-auto.jpg'),
      checked('no back', '2026-12-30T19:20:00+00:00', null),
      checked('since', '2026-12-30T20:20:00+00:00', 'u/b-back-flat-auto.jpg'),
    ]
    expect(touchUpQueue(cards).map((c) => c.id)).toEqual(['before'])
  })

  it('takes unchecked photos and ones checked before the card finder, once', () => {
    const cards = [
      withPhoto('new'),
      { ...withPhoto('old'), photos_checked_at: '2026-11-02T10:00:00+00:00' },
      { ...withPhoto('done'), photos_checked_at: '2027-01-02T10:00:00+00:00' },
      makeCard({ id: 'none', front_image_path: null, back_image_path: null }),
    ]
    expect(touchUpQueue(cards).map((c) => c.id)).toEqual(['new', 'old'])
  })
})
