import { fireEvent, render, screen } from '@testing-library/react'
import { beforeAll, expect, it, vi } from 'vitest'
import { Lightbox } from './Lightbox'

vi.mock('../hooks/usePhotos', () => ({ usePhotoUrl: (path: string) => ({ data: path }) }))
beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = () => {}
})

const photos = [
  { path: 'f.webp', label: 'Front' },
  { path: 'b.webp', label: 'Back' },
]
const open = (start = 0) => {
  const onClose = vi.fn()
  render(<Lightbox photos={photos} start={start} onClose={onClose} />)
  return onClose
}
const showing = () => screen.getByRole('button', { pressed: true }).textContent

function drag(alt: string, dx: number, dy = 0) {
  const el = screen.getByAltText(alt)
  fireEvent.pointerDown(el, { pointerId: 1, clientX: 200, clientY: 200 })
  fireEvent.pointerMove(el, { pointerId: 1, clientX: 200 + dx, clientY: 200 + dy })
  fireEvent.pointerUp(el, { pointerId: 1, clientX: 200 + dx, clientY: 200 + dy })
}

it('swipes between front and back, and stops at the ends', () => {
  open()
  drag('Front', 100)
  expect(showing()).toBe('Front')
  drag('Front', -100)
  expect(showing()).toBe('Back')
  drag('Back', -100)
  expect(showing()).toBe('Back')
  drag('Back', 100)
  expect(showing()).toBe('Front')
})

it('ignores a short or mostly vertical drag', () => {
  open()
  drag('Front', -30)
  drag('Front', -80, 200)
  expect(showing()).toBe('Front')
})

it('flips with the arrow keys and closes on the photo that was showing', () => {
  const onClose = open()
  fireEvent.keyDown(window, { key: 'ArrowRight' })
  expect(showing()).toBe('Back')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledWith(1)
})
