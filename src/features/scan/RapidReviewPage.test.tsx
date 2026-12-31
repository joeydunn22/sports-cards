import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardScan } from '../../types/card'
import { readingRow } from './accuracy'
import type { Extraction } from './extraction'
import { RapidReviewPage } from './RapidReviewPage'

const { state, mutate } = vi.hoisted(() => ({ state: { scans: [] as unknown[] }, mutate: vi.fn() }))
vi.mock('../../hooks/useScans', () => ({
  NO_SCANS: [],
  useScans: () => ({ data: state.scans, isPending: false }),
  useConfirmScan: () => ({ mutate }),
  useScanPolling: () => {},
}))
vi.mock('../../hooks/useCards', () => ({ NO_CARDS: [], useCards: () => ({ data: [] }) }))
vi.mock('../../hooks/usePhotos', () => ({ usePhotoUrl: () => ({ data: undefined }) }))
vi.mock('../../hooks/useSetParallels', () => {
  const p = (parallel: string, print_run: number | null) => ({ year: '2023', set_name: 'Topps Chrome', insert_name: '', parallel, print_run, source: 'cardpedia' })
  return { NO_PARALLELS: [], useSetParallels: () => ({ data: [p('Refractor', null), p('Gold Refractor', 50)] }) }
})

const extraction: Extraction = {
  player: 'Corbin Carroll',
  year: '2023',
  set_name: 'Topps Chrome',
  card_number: '150',
  sport: 'Baseball',
  parallel: 'Prism Refractor',
  is_rookie: false,
  triage: 'ready',
  model: 'm',
  uncertain_fields: ['parallel', 'is_rookie'],
}

function open(change: Partial<Extraction> = {}) {
  const scan = { id: 's1', status: 'ready', front_image_path: 'f', back_image_path: null, extraction: { ...extraction, ...change } }
  state.scans = [scan as unknown as CardScan]
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <RapidReviewPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

describe('answering in the quick review', () => {
  beforeEach(() => {
    sessionStorage.clear()
    mutate.mockClear()
  })

  it('saves the tapped parallel with its print run, and logs both as corrections', async () => {
    const user = open()
    await user.click(screen.getByRole('button', { name: 'Gold Refractor /50' }))
    await user.click(screen.getByRole('button', { name: 'RC' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const { input } = mutate.mock.calls[0][0]
    expect(input).toMatchObject({ parallel: 'Gold Refractor', print_run: 50, is_rookie: true, player: 'Corbin Carroll' })
    expect(readingRow(extraction, input)?.final_wrong).toEqual(expect.arrayContaining(['parallel', 'print_run', 'is_rookie']))
  })

  it('takes a typed answer', async () => {
    const user = open()
    const box = screen.getByRole('textbox', { name: 'Parallel' })
    await user.clear(box)
    await user.type(box, 'Pink Refractor')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(mutate.mock.calls[0][0].input.parallel).toBe('Pink Refractor')
  })

  it('unlocks Save once a blank required field is filled in', async () => {
    const user = open({ card_number: '', uncertain_fields: [] })
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Card #' }), '150')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(mutate.mock.calls[0][0].input.card_number).toBe('150')
  })
})
