import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardpediaImport } from '../../hooks/useCardpedia'
import { CardpediaPanel } from './SetDetailPage'

const mutate = vi.hoisted(() => vi.fn())
vi.mock('../../lib/supabase', () => ({ supabase: {} }))
vi.mock('../../hooks/useCardpedia', async (original) => ({
  ...(await original<object>()),
  useImportFromCardpedia: () => ({ mutate, isPending: false, error: null }),
}))

const set = { year: '1990', set_name: 'Score Traded' }
const found = (status: CardpediaImport['status']): CardpediaImport => ({
  ...set,
  id: 'i1',
  status,
  page: status === 'done' ? '1990 Score Rookie/Traded' : null,
  parallels: 0,
  cards: 110,
  error: null,
  updated_at: '2026-12-31T12:00:00Z',
})

describe('CardpediaPanel', () => {
  beforeEach(() => mutate.mockClear())

  it('looks again for a set that wasn’t found, with one tap and no page name', () => {
    render(<CardpediaPanel set={set} found={found('not_found')} />)
    fireEvent.click(screen.getByRole('button', { name: 'Look again (free)' }))
    expect(mutate).toHaveBeenCalledWith({ sets: [set], again: true })
    expect(screen.getByLabelText('Cardpedia page title')).toBeInTheDocument()
  })

  it('keeps the page name out of the way for a set that was read', () => {
    render(<CardpediaPanel set={set} found={found('done')} />)
    expect(screen.getByRole('button', { name: 'Read again' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Cardpedia page title')).toBeNull()
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://baseballcardpedia.com/index.php/1990_Score_Rookie/Traded')
  })
})
