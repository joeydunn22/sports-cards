import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WholePhoto } from './WholePhoto'

type FakeImage = { src: string; onload?: () => void; onerror?: () => void }
let loading: FakeImage[] = []

beforeEach(() => {
  loading = []
  vi.stubGlobal(
    'Image',
    class {
      src = ''
      constructor() {
        loading.push(this)
      }
    },
  )
})
afterEach(() => vi.unstubAllGlobals())

it('shows the photo only once it has fully loaded', () => {
  render(<WholePhoto url="a.jpg" label="Back" />)
  expect(screen.queryByRole('img')).toBeNull()
  expect(screen.getByText('Loading…')).toBeInTheDocument()
  act(() => loading[0].onload?.())
  expect(screen.getByRole('img', { name: 'Back' })).toHaveAttribute('src', 'a.jpg')
})

it('waits again when the photo changes, ignoring the old one', () => {
  const { rerender } = render(<WholePhoto url="a.jpg" label="Front" />)
  rerender(<WholePhoto url="b.jpg" label="Front" />)
  act(() => loading[0].onload?.())
  expect(screen.queryByRole('img')).toBeNull()
  act(() => loading[1].onload?.())
  expect(screen.getByRole('img')).toHaveAttribute('src', 'b.jpg')
})

it('says so when the photo can’t be loaded', () => {
  render(<WholePhoto url="a.jpg" label="Front" />)
  act(() => loading[0].onerror?.())
  expect(screen.getByText('Couldn’t load')).toBeInTheDocument()
})
