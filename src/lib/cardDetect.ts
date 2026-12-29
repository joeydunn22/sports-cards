/** Pixel and box helpers shared by the card finder and the photo touch-up. Pure, on raw RGBA pixels. */

export type Pixels = { width: number; height: number; data: Uint8ClampedArray }

/** A box in normalized coordinates: 0..1 of the image width/height. */
export type Box = { x: number; y: number; w: number; h: number }

/** Top-to-bottom rows, left-to-right within a row. */
export function readingOrder(boxes: Box[]): Box[] {
  if (boxes.length < 2) return boxes
  const heights = boxes.map((b) => b.h).sort((a, b) => a - b)
  const rowTolerance = heights[Math.floor(heights.length / 2)] / 2
  const byY = [...boxes].sort((a, b) => cy(a) - cy(b))
  const rows: Box[][] = []
  for (const box of byY) {
    const row = rows.at(-1)
    if (row && Math.abs(cy(box) - cy(row[0])) <= rowTolerance) row.push(box)
    else rows.push([box])
  }
  return rows.flatMap((row) => row.sort((a, b) => cx(a) - cx(b)))
}

/** Adds a margin around a box (normalized), clamped to the image. */
export function padBox(box: Box, margin: number): Box {
  const x = Math.max(0, box.x - box.w * margin)
  const y = Math.max(0, box.y - box.h * margin)
  const right = Math.min(1, box.x + box.w * (1 + margin))
  const bottom = Math.min(1, box.y + box.h * (1 + margin))
  return { x, y, w: right - x, h: bottom - y }
}

const cx = (b: Box) => b.x + b.w / 2
const cy = (b: Box) => b.y + b.h / 2

export function toGray({ data, width, height }: Pixels): Uint8Array {
  const gray = new Uint8Array(width * height)
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000
  }
  return gray
}

export function otsuThreshold(gray: Uint8Array): number {
  const hist = new Array<number>(256).fill(0)
  for (const v of gray) hist[v]++
  const total = gray.length
  let sumAll = 0
  for (let i = 0; i < 256; i++) sumAll += i * hist[i]

  let sumBg = 0
  let weightBg = 0
  let best = 0
  let threshold = 127
  for (let t = 0; t < 256; t++) {
    weightBg += hist[t]
    if (weightBg === 0) continue
    const weightFg = total - weightBg
    if (weightFg === 0) break
    sumBg += t * hist[t]
    const meanBg = sumBg / weightBg
    const meanFg = (sumAll - sumBg) / weightFg
    const between = weightBg * weightFg * (meanBg - meanFg) ** 2
    if (between > best) {
      best = between
      threshold = t
    }
  }
  return threshold
}

/** Average brightness of the outer edge of the photo: that's the background. */
export function borderMean(gray: Uint8Array, width: number, height: number): number {
  let sum = 0
  let count = 0
  for (let x = 0; x < width; x++) {
    sum += gray[x] + gray[(height - 1) * width + x]
    count += 2
  }
  for (let y = 0; y < height; y++) {
    sum += gray[y * width] + gray[y * width + width - 1]
    count += 2
  }
  return sum / count
}

/** Square dilation, done as two separable passes. */
export function dilate(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const horizontal = new Uint8Array(mask.length)
  for (let y = 0; y < height; y++) {
    const row = y * width
    let run = -1 // index of the last set pixel seen
    for (let x = 0; x < width; x++) {
      if (mask[row + x]) run = x
      if (run >= 0 && x - run <= radius) horizontal[row + x] = 1
    }
    run = -1
    for (let x = width - 1; x >= 0; x--) {
      if (mask[row + x]) run = x
      if (run >= 0 && run - x <= radius) horizontal[row + x] = 1
    }
  }
  const out = new Uint8Array(mask.length)
  for (let x = 0; x < width; x++) {
    let run = -1
    for (let y = 0; y < height; y++) {
      if (horizontal[y * width + x]) run = y
      if (run >= 0 && y - run <= radius) out[y * width + x] = 1
    }
    run = -1
    for (let y = height - 1; y >= 0; y--) {
      if (horizontal[y * width + x]) run = y
      if (run >= 0 && run - y <= radius) out[y * width + x] = 1
    }
  }
  return out
}
