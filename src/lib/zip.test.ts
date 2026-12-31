import { describe, expect, it } from 'vitest'
import { crc32, makeZip } from './zip'

const bytes = (text: string) => new TextEncoder().encode(text)

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(bytes('123456789'))).toBe(0xcbf43926)
  })
})

describe('makeZip', () => {
  it('lists every file with its size, checksum and place', async () => {
    const zip = await makeZip([
      { name: 'cards.csv', data: new Blob(['a,b']) },
      { name: 'photos/José.jpg', data: new Blob([new Uint8Array([1, 2, 3, 4])]) },
    ])
    const all = new Uint8Array(await zip.arrayBuffer())
    const view = new DataView(all.buffer)
    const end = all.length - 22
    expect(view.getUint32(end, true)).toBe(0x06054b50)
    expect(view.getUint16(end + 10, true)).toBe(2)
    let at = view.getUint32(end + 16, true)
    const found: [string, string][] = []
    for (let i = 0; i < 2; i++) {
      expect(view.getUint32(at, true)).toBe(0x02014b50)
      const size = view.getUint32(at + 24, true)
      const nameLength = view.getUint16(at + 28, true)
      const local = view.getUint32(at + 42, true)
      const name = new TextDecoder().decode(all.slice(at + 46, at + 46 + nameLength))
      expect(view.getUint32(local, true)).toBe(0x04034b50)
      const data = all.slice(local + 30 + nameLength, local + 30 + nameLength + size)
      expect(view.getUint32(at + 16, true)).toBe(crc32(data))
      found.push([name, [...data].join()])
      at += 46 + nameLength
    }
    expect(found).toEqual([
      ['cards.csv', [...bytes('a,b')].join()],
      ['photos/José.jpg', '1,2,3,4'],
    ])
  })
})
