import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardScan } from '../types/card'
import { recutQueue, useRecutScans } from './useRecutScans'
import { SCANS_KEY } from './useScans'

const mocks = vi.hoisted(() => ({ upload: vi.fn(async () => {}), remove: vi.fn(async () => {}), rows: { stored: true } }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: () => ({
      update: (row: object) => {
        const query = { eq: () => query, select: async () => ({ data: mocks.rows.stored ? [row] : [], error: null }) }
        return query
      },
    }),
  },
}))
vi.mock('./usePhotos', () => ({
  currentUserId: async () => 'u',
  downloadPhoto: async (path: string) => {
    if (path.includes('broken')) throw new Error('gone')
    return new Blob([path])
  },
  uploadPhoto: mocks.upload,
  removePhotos: mocks.remove,
}))
vi.mock('../lib/printRun', () => ({ savedBackTurn: () => 3 }))
vi.mock('../lib/photos', async (original) => ({
  ...(await original<object>()),
  loadImage: async () => ({}),
  releaseImage: () => {},
  imagePixels: () => ({}),
  wholePhoto: async () => ({ whole: true, flat: true, auto: true, photo: { ext: 'jpg' }, thumb: { ext: 'jpg' } }),
}))

const scan = (id: string, over: Partial<CardScan> = {}) =>
  ({
    id,
    created_at: '2026-12-30T19:12:00Z',
    front_image_path: `u/${id}-front-flat-auto.jpg`,
    back_image_path: `u/${id}-back-flat-auto.jpg`,
    front_raw_path: `u/${id}-front-raw.jpg`,
    back_raw_path: `u/${id}-back-raw.jpg`,
    ...over,
  }) as CardScan

function run(scans: CardScan[]) {
  const client = new QueryClient()
  client.setQueryData(SCANS_KEY, scans)
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  renderHook(() => useRecutScans(scans), { wrapper })
  return () => client.getQueryData<CardScan[]>(SCANS_KEY)!
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows.stored = true
})

describe('recutQueue', () => {
  it('takes cards cut before holders were kept, once, while the unedited copy is there', () => {
    const scans = [
      scan('old'),
      scan('done', { front_image_path: 'u/x-front-whole-flat-auto.jpg' }),
      scan('no copy', { front_raw_path: null }),
      scan('new', { created_at: '2026-12-31T10:00:00Z' }),
    ]
    expect(recutQueue(scans).map((s) => s.id)).toEqual(['old'])
  })
})

describe('useRecutScans', () => {
  it('replaces both photos, and goes on past a card whose copy is gone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const now = run([scan('a', { front_raw_path: 'u/broken.jpg' }), scan('b')])
    await waitFor(() => expect(now()[1].front_image_path).toMatch(/-front-whole-flat-auto\.jpg$/))
    expect(now()[1].back_image_path).toMatch(/-back-whole-flat-auto\.jpg$/)
    expect(now()[0].front_image_path).toBe('u/a-front-flat-auto.jpg')
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('takes its new photos away again when the card was reviewed meanwhile', async () => {
    mocks.rows.stored = false
    const now = run([scan('a')])
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1))
    expect(now()[0].front_image_path).toBe('u/a-front-flat-auto.jpg')
  })
})
