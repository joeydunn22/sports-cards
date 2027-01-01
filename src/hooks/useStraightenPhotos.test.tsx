import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeCard } from '../test/makeCard'
import type { Card } from '../types/card'
import { CARDS_KEY } from './useCards'
import { straightenQueue, useStraightenPhotos } from './useStraightenPhotos'

const mocks = vi.hoisted(() => ({ remove: vi.fn(async () => {}), rows: { stored: true } }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: () => ({
      update: () => {
        const query = { eq: () => query, select: async () => ({ data: mocks.rows.stored ? [{}] : [], error: null }) }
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
  uploadPhoto: async () => {},
  removePhotos: mocks.remove,
}))
vi.mock('../lib/photos', async (original) => ({
  ...(await original<object>()),
  squarePhoto: async () => ({ whole: true, square: true, flat: true, auto: true, photo: { ext: 'jpg' }, thumb: { ext: 'jpg' } }),
}))

const card = (id: string, front: string, back: string | null = null) =>
  makeCard({ id, front_image_path: front, back_image_path: back, photos_checked_at: '2026-12-31T00:00:00Z' })

function run(cards: Card[]) {
  const client = new QueryClient()
  client.setQueryData(CARDS_KEY, cards)
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  renderHook(() => useStraightenPhotos('cards', cards), { wrapper })
  return () => client.getQueryData<Card[]>(CARDS_KEY)!
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows.stored = true
})

it('straightenQueue takes only whole photos that were never straightened', () => {
  const cards = [
    card('old', 'u/1-front-whole-flat-auto.jpg'),
    card('glare', 'u/2-front-flat-auto.jpg', 'u/2-back-whole-flat-auto-glare.jpg'),
    card('done', 'u/3-front-whole-square-flat-auto.jpg'),
    card('usual', 'u/4-front-flat-auto.jpg'),
  ]
  expect(straightenQueue(cards).map((c) => c.id)).toEqual(['old', 'glare'])
})

describe('useStraightenPhotos', () => {
  it('replaces both sides, and goes on past a photo that is gone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const now = run([
      card('a', 'u/broken-front-whole-flat-auto.jpg'),
      card('b', 'u/b-front-whole-flat-auto.jpg', 'u/b-back-whole-flat-auto.jpg'),
    ])
    await waitFor(() => expect(now()[1].back_image_path).toMatch(/-back-whole-square-flat-auto\.jpg$/))
    expect(now()[1].front_image_path).toMatch(/-front-whole-square-flat-auto\.jpg$/)
    expect(now()[1].photos_checked_at).toBe('2026-12-31T00:00:00Z')
    expect(now()[0].front_image_path).toBe('u/broken-front-whole-flat-auto.jpg')
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('takes its new photo away again when the old one was replaced meanwhile', async () => {
    mocks.rows.stored = false
    const now = run([card('a', 'u/a-front-whole-flat-auto.jpg')])
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1))
    expect(now()[0].front_image_path).toBe('u/a-front-whole-flat-auto.jpg')
  })
})
