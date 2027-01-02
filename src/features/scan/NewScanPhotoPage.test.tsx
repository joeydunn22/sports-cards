import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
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
  closeUp: () => ({ box: { x: 0, y: 0, w: 0.5, h: 0.5 }, pixels: { data: new Uint8ClampedArray(16), width: 2, height: 2 } }),
  drawPixels: () => {},
  findCards: async () => [small, big],
}))

beforeEach(() => vi.clearAllMocks())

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

it('cuts exactly at the corners dragged in the close-up', async () => {
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
  HTMLElement.prototype.setPointerCapture = () => {}
  render(
    <MemoryRouter initialEntries={['/scan/s1/photo/front/new']}>
      <Routes>
        <Route path="/scan/:id/photo/:side/new" element={<NewScanPhotoPage />} />
        <Route path="/scan/:id" element={<p>review</p>} />
      </Routes>
    </MemoryRouter>,
  )
  fireEvent.change(screen.getByLabelText(/From library/), { target: { files: [new File(['x'], 'a.jpg')] } })
  fireEvent.click(await screen.findByRole('button', { name: 'Fit the corners close up' }))
  document.querySelector('canvas')!.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect
  const corner = screen.getByRole('button', { name: 'Top-left corner' })
  // The close-up shows the photo's top left quarter, so 10 px of it are 5% of the photo.
  fireEvent.pointerDown(corner, { clientX: 50, clientY: 50 })
  fireEvent.pointerMove(corner, { clientX: 40, clientY: 60 })
  fireEvent.pointerUp(corner)
  fireEvent.click(screen.getByRole('button', { name: 'Replace front photo' }))
  await screen.findByText('review')
  const outline = (mocks.crop.mock.calls as unknown as [unknown, Outline][])[0][1]
  expect(outline.keep).toBeUndefined()
  expect(outline.quad[0].x).toBeCloseTo(big.quad[0].x - 0.05)
  expect(outline.quad[0].y).toBeCloseTo(big.quad[0].y + 0.05)
  expect(outline.quad[2].x).toBeCloseTo(big.quad[2].x)
})
