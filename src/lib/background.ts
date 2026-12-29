import type { Pixels } from './cardDetect'

/**
 * Tells what lies on the background from the background itself, whatever it is: carpet, a table, a cloth.
 * The background is learned from the photo: its colour, brightness and texture, each allowed to drift smoothly
 * across the picture (a lamp lights one side more), measured cell by cell and fitted to the cells that agree,
 * starting from the ones along the photo's edge.
 */

/** Size of a cell in pixels: big enough to measure texture, small enough to follow the gap between cards. */
export const CELL = 6
/** Smallest spread assumed for each measure (log brightness, red share, blue share, log texture), so a perfectly even cloth isn't too strict. */
const MIN_SPREAD = [0.05, 0.004, 0.004, 0.16]
/** Largest spread believed: more than this means cards have crept into the fit. */
const MAX_SPREAD = [0.22, 0.012, 0.012, 0.32]
/** The surface gets more freedom each round: a tilted plane first, bends only once the background is known. */
const ROUND_TERMS = [1, 3, 3, 6, 6, 6]
/** Cells further off than this (in spreads) aren't used for the next fit. */
const KEEP = 2.5
/** Share of the photo along its edge that the first fit uses. */
const RIM = 0.06

/** `width` and `height` are the photo's. */
export type CellMap = { cols: number; rows: number; off: Float32Array; width: number; height: number }

/** How unlike the background each cell is, in spreads: carpet mostly stays under 2, a card is far above. */
export function backgroundMap({ width, height, data }: Pixels): CellMap {
  const cols = Math.floor(width / CELL)
  const rows = Math.floor(height / CELL)
  const n = cols * rows
  const features = [0, 1, 2, 3].map(() => new Float32Array(n))
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      let r = 0
      let g = 0
      let b = 0
      let sq = 0
      let sum = 0
      for (let y = cy * CELL; y < (cy + 1) * CELL; y++) {
        for (let x = cx * CELL; x < (cx + 1) * CELL; x++) {
          const i = (y * width + x) * 4
          r += data[i]
          g += data[i + 1]
          b += data[i + 2]
          const v = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000
          sum += v
          sq += v * v
        }
      }
      const count = CELL * CELL
      const mean = sum / count
      const i = cy * cols + cx
      const total = r + g + b + 3
      features[0][i] = Math.log(mean + 4)
      features[1][i] = r / total
      features[2][i] = b / total
      features[3][i] = Math.log((Math.sqrt(Math.max(0, sq / count - mean * mean)) + 1.5) / (mean + 8))
    }
  }
  const smooth = features.map((f) => blurCells(f, cols, rows))

  let use = new Uint8Array(n)
  const rx = Math.max(2, Math.round(cols * RIM))
  const ry = Math.max(2, Math.round(rows * RIM))
  for (let i = 0; i < n; i++) {
    const x = i % cols
    const y = (i - x) / cols
    use[i] = x < rx || y < ry || x >= cols - rx || y >= rows - ry ? 1 : 0
  }
  let off = new Float32Array(n)
  for (const size of ROUND_TERMS) {
    off = new Float32Array(n)
    smooth.forEach((f, k) => {
      const fit = fitSurface(f, use, cols, rows, size)
      const residual = f.map((v, i) => v - surfaceAt(fit, i, cols, rows))
      const chosen = Array.from(residual).filter((_, i) => use[i]).map(Math.abs).sort((a, b) => a - b)
      const spread = Math.min(MAX_SPREAD[k], Math.max(MIN_SPREAD[k], 1.48 * (chosen[Math.floor(chosen.length / 2)] ?? 0)))
      for (let i = 0; i < n; i++) off[i] += (residual[i] / spread) ** 2
    })
    for (let i = 0; i < n; i++) off[i] = Math.sqrt(off[i] / 4)
    const next = off.map((v) => (v < KEEP ? 1 : 0))
    use = Uint8Array.from(next)
  }
  return { cols, rows, off, width, height }
}

/** 3×3 average of cells. */
function blurCells(f: Float32Array, cols: number, rows: number): Float32Array {
  const out = new Float32Array(f.length)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let sum = 0
      let n = 0
      for (let v = Math.max(0, y - 1); v <= Math.min(rows - 1, y + 1); v++) {
        for (let u = Math.max(0, x - 1); u <= Math.min(cols - 1, x + 1); u++) {
          sum += f[v * cols + u]
          n++
        }
      }
      out[y * cols + x] = sum / n
    }
  }
  return out
}

const terms = (i: number, cols: number, rows: number) => {
  const x = ((i % cols) + 0.5) / cols - 0.5
  const y = (Math.floor(i / cols) + 0.5) / rows - 0.5
  return [1, x, y, x * x, x * y, y * y]
}

function surfaceAt(fit: number[], i: number, cols: number, rows: number): number {
  const t = terms(i, cols, rows)
  return fit.reduce((s, v, k) => s + v * t[k], 0)
}

/** Least-squares smooth surface (the first `size` terms) through the cells in use. */
function leastSquares(f: Float32Array, use: Uint8Array, cols: number, rows: number, size: number): number[] {
  const m = Array.from({ length: size }, () => new Array<number>(size + 1).fill(0))
  for (let i = 0; i < f.length; i++) {
    if (!use[i]) continue
    const t = terms(i, cols, rows)
    for (let a = 0; a < size; a++) {
      for (let b = 0; b < size; b++) m[a][b] += t[a] * t[b]
      m[a][size] += t[a] * f[i]
    }
  }
  for (let a = 0; a < size; a++) m[a][a] += 1e-3 // keeps it solvable when few cells agree
  for (let c = 0; c < size; c++) {
    let p = c
    for (let r = c + 1; r < size; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r
    ;[m[c], m[p]] = [m[p], m[c]]
    for (let r = 0; r < size; r++) {
      if (r === c) continue
      const k = m[r][c] / m[c][c]
      for (let j = c; j <= size; j++) m[r][j] -= k * m[c][j]
    }
  }
  return m.map((row, i) => row[size] / row[i])
}

/** The same, twice: the second time without the quarter of cells that fit worst. */
function fitSurface(f: Float32Array, use: Uint8Array, cols: number, rows: number, size: number): number[] {
  const first = leastSquares(f, use, cols, rows, size)
  const residual = f.map((v, i) => (use[i] ? Math.abs(v - surfaceAt(first, i, cols, rows)) : Infinity))
  const sorted = residual.filter((v) => v < Infinity).sort()
  const limit = sorted[Math.floor(sorted.length * 0.75)] ?? Infinity
  return leastSquares(f, Uint8Array.from(residual, (v) => (v <= limit ? 1 : 0)), cols, rows, size)
}
