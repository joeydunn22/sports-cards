import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { expect, it, vi } from 'vitest'
import type { Outline } from '../../lib/cardFinder'
import { NewScanPhotoPage } from './NewScanPhotoPage'

const mocks = vi.hoisted(() => ({ save: vi.fn(async () => {}), crop: vi.fn(async () => 'crop') }))
const box = (x: number, size: number): Outline => {
  const quad: Outline['quad'] = [{ x, y: 0.1 }, { x: x + size, y: 0.1 }, { x: x + size, y: 0.1 + size }, { x, y: 0.1 + size }]
  return { quad, holder: quad }
}
const [small, big] = [box(0.1, 0.2), box(0.5, 0.4)]

vi.mock('../../hooks/useScans', () => ({
  useScans: () => ({ data: [{ id: 's1', front_image_path: 'u/f.jpg', back_image_path: null }], isPending: false }),
  useReplaceScanPhoto: () => ({ mutateAsync: mocks.save }),
}))
vi.mock('../../lib/sidePhoto', () => ({ cropScanSide: mocks.crop }))
vi.mock('../../lib/photos', async (original) => ({
  ...(await original<object>()),
  loadImage: async () => ({}),
  findCards: async () => [small, big],
}))

it('saves the card tapped in a photo of several, and goes back to the review', async () => {
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
  render(
    <MemoryRouter initialEntries={['/scan/s1/photo/front/new?from=deck']}>
      <Routes>
        <Route path="/scan/:id/photo/:side/new" element={<NewScanPhotoPage />} />
        <Route path="/scan/:id" element={<p>review</p>} />
      </Routes>
    </MemoryRouter>,
  )
  fireEvent.change(screen.getByLabelText(/From library/), { target: { files: [new File(['x'], 'a.jpg')] } })
  await screen.findByText('Tap the card you want.')
  const image = document.querySelector('section img')!
  image.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect
  fireEvent.click(screen.getByRole('button', { name: /Tap a missed card/ }), { clientX: 20, clientY: 20 })
  fireEvent.click(screen.getByRole('button', { name: 'Replace front photo' }))
  await screen.findByText('review')
  await waitFor(() => expect(mocks.crop).toHaveBeenCalledWith(expect.anything(), small, 'front'))
  expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ side: 'front', crop: 'crop' }))
})
