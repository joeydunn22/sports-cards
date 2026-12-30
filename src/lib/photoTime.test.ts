import { describe, expect, it } from 'vitest'
import { exifFacts } from './photoTime'

/** The start of a camera JPEG: a JFIF segment, then EXIF with the time taken. */
function jpeg(taken: string, fraction: string | null, little: boolean): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(160))
  const write = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  view.setUint16(0, 0xffd8)
  view.setUint16(2, 0xffe0)
  view.setUint16(4, 8)
  view.setUint16(12, 0xffe1)
  view.setUint16(14, 140)
  write(16, 'Exif')
  const tiff = 22
  view.setUint16(tiff, little ? 0x4949 : 0x4d4d)
  view.setUint16(tiff + 2, 42, little)
  view.setUint32(tiff + 4, 8, little)
  const entry = (at: number, tag: number, type: number, length: number) => {
    view.setUint16(at, tag, little)
    view.setUint16(at + 2, type, little)
    view.setUint32(at + 4, length, little)
  }
  view.setUint16(tiff + 8, 1, little)
  entry(tiff + 10, 0x8769, 4, 1)
  view.setUint32(tiff + 18, 30, little)
  view.setUint16(tiff + 30, fraction ? 2 : 1, little)
  entry(tiff + 32, 0x9003, 2, 20)
  view.setUint32(tiff + 40, 70, little)
  if (fraction) {
    entry(tiff + 44, 0x9291, 2, 4)
    write(tiff + 52, fraction)
  }
  write(tiff + 70, taken)
  return view.buffer
}

const takenAt = (buffer: ArrayBuffer) => exifFacts(buffer).takenAt

describe('exifFacts', () => {
  it.each([true, false])('reads the time and its fraction (little-endian: %s)', (little) => {
    expect(takenAt(jpeg('2026:12:30 10:14:57', '123', little))).toBe('2026:12:30 10:14:57.123')
    expect(takenAt(jpeg('2026:12:30 10:14:57', null, little))).toBe('2026:12:30 10:14:57')
  })

  it('gives null when there is none, or it is cut short', () => {
    expect(takenAt(new ArrayBuffer(0))).toBeNull()
    expect(takenAt(new Uint8Array(100).buffer)).toBeNull()
    expect(takenAt(jpeg('0000:00:00 00:00:00', null, true))).toBeNull()
    expect(takenAt(jpeg('2026:12:30 10:14:57', null, true).slice(0, 80))).toBeNull()
  })

  it('reads which way up the photo is shown, also without a time', () => {
    const view = new DataView(new ArrayBuffer(60))
    view.setUint16(0, 0xffd8)
    view.setUint16(2, 0xffe1)
    view.setUint16(4, 40)
    ;[...'Exif'].forEach((c, i) => view.setUint8(6 + i, c.charCodeAt(0)))
    view.setUint16(12, 0x4d4d)
    view.setUint32(16, 8)
    view.setUint16(20, 1)
    view.setUint16(22, 0x0112)
    view.setUint16(30, 6)
    expect(exifFacts(view.buffer)).toEqual({ takenAt: null, turned: 1 })
  })
})
