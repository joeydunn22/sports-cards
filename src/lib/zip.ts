/**
 * Writes ZIP files, uncompressed (photos already are), so a backup opens anywhere without another library.
 * The files' bytes stay in their Blobs; only checksums are worked out here.
 */
export type ZipEntry = { name: string; data: Blob }

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const VERSION = 20
/** File names are UTF-8 ("José"). */
const UTF8 = 0x0800

/** Little-endian fields: [size in bytes, value]. */
function fields(...parts: [2 | 4, number][]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, [size]) => n + size, 0))
  const view = new DataView(out.buffer)
  let at = 0
  for (const [size, value] of parts) {
    if (size === 2) view.setUint16(at, value, true)
    else view.setUint32(at, value, true)
    at += size
  }
  return out
}

/** The DOS date and time ZIP uses (two-second steps, from 1980). */
function dosTime(d: Date): [time: number, date: number] {
  return [
    (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  ]
}

export async function makeZip(entries: ZipEntry[], when = new Date()): Promise<Blob> {
  const [time, date] = dosTime(when)
  const body: BlobPart[] = []
  const directory: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  for (const { name, data } of entries) {
    const nameBytes = new TextEncoder().encode(name)
    const crc = crc32(new Uint8Array(await data.arrayBuffer()))
    // Shared by the file's own header and its line in the directory.
    const common: [2 | 4, number][] = [
      [2, VERSION], [2, UTF8], [2, 0], [2, time], [2, date],
      [4, crc], [4, data.size], [4, data.size], [2, nameBytes.length], [2, 0],
    ]
    const header = fields([4, 0x04034b50], ...common)
    directory.push(fields([4, 0x02014b50], [2, VERSION], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), nameBytes)
    body.push(header, nameBytes, data)
    offset += header.length + nameBytes.length + data.size
  }
  const size = directory.reduce((n, part) => n + part.length, 0)
  const end = fields(
    [4, 0x06054b50], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, size], [4, offset], [2, 0],
  )
  return new Blob([...body, ...directory, end], { type: 'application/zip' })
}
