import type { ChartKind } from './model'

export const CHART_SIZE = 200
export const CHART_COLORS = ['#7a64e0', '#ffa9b9', '#2b1c17', '#ffd36e', '#6fbf98']
export const INK = '#1c1517'
const color = (i: number): string => CHART_COLORS[i % CHART_COLORS.length]
const round = (n: number): number => Math.round(n * 1000) / 1000

type Shape =
  | { shape: 'rect'; x: number; y: number; width: number; height: number; rx: number }
  | { shape: 'circle'; cx: number; cy: number; r: number }
  | { shape: 'path'; d: string; evenOdd?: boolean }

export type ChartMark = Shape & { fill: string; stroke?: string; strokeWidth?: number }
export interface Caption {
  index: number
  slice?: number
  x: number
  y: number
  width: number
}

export interface Plot {
  marks: ChartMark[]
  captions: Caption[]
}

/** The same 200 × 200 coordinate space drives the drawer thumbnails, canvas and vector export. */
export function chartPlot(kind: ChartKind, values: readonly number[]): Plot {
  // Normalise first so a sum or a range spanning two very large numbers cannot overflow.
  const scale = Math.max(...values.map(Math.abs)) || 1
  const data = values.map((v) => v / scale)
  if (kind === 'pie' || kind === 'donut') return slices(data, kind === 'donut' ? 52 : 0)

  const min = Math.min(0, ...data)
  const max = Math.max(0, ...data)
  const y = (v: number): number => round(168 - ((v - min) / (max - min || 1)) * 146)
  const zero = y(0)
  const marks: ChartMark[] = [
    { shape: 'path', d: `M16 12V171M16 ${zero}H190`, fill: 'none', stroke: INK, strokeWidth: 2.5 },
  ]
  const captions: Caption[] = []
  const slot = 168 / data.length
  const stride = Math.ceil(data.length / 7)
  const points = data.map((v, i) => {
    const x = round(20 + slot * (i + 0.5))
    if (i % stride === 0) captions.push({ index: i, x, y: 185, width: Math.min(slot * stride - 3, 2 * Math.min(x, CHART_SIZE - x) - 4) })
    return { x, y: y(v) }
  })
  if (kind === 'bar') {
    const width = round(slot * 0.62)
    for (const [i, p] of points.entries()) {
      const height = round(Math.abs(zero - p.y))
      marks.push({ shape: 'rect', x: round(p.x - width / 2), y: Math.min(zero, p.y), width, height, rx: Math.min(3, width / 2, height / 2), fill: color(i) })
    }
  } else {
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ')
    if (points.length > 1) marks.push({ shape: 'path', d, fill: 'none', stroke: color(0), strokeWidth: 4 })
    for (const [i, p] of points.entries()) {
      marks.push({ shape: 'circle', cx: p.x, cy: p.y, r: Math.min(5, slot / 3), fill: color(i === 0 ? 0 : 2) })
    }
  }
  return { marks, captions }
}

function slices(values: number[], hole: number): Plot {
  const marks: ChartMark[] = []
  const captions: Caption[] = []
  const positive = values.map((v, i) => ({ v, i })).filter(({ v }) => v > 0)
  const total = positive.reduce((sum, { v }) => sum + v, 0)
  const point = (r: number, angle: number) => ({ x: round(100 + r * Math.cos(angle)), y: round(100 + r * Math.sin(angle)) })
  const pt = (r: number, angle: number): string => {
    const { x, y } = point(r, angle)
    return `${x} ${y}`
  }
  const ring = (r: number) => `M${100 - r} 100 A${r} ${r} 0 1 0 ${100 + r} 100 A${r} ${r} 0 1 0 ${100 - r} 100 Z`
  let from = -Math.PI / 2
  for (const { v, i } of positive) {
    const paint = { fill: color(i), stroke: '#ffffff', strokeWidth: 2 }
    const sweep = v / total * Math.PI * 2
    const to = from + sweep
    if (sweep >= Math.PI * 2 - 0.00001) {
      marks.push(hole
        ? { shape: 'path', d: `${ring(90)} ${ring(hole)}`, evenOdd: true, ...paint }
        : { shape: 'circle', cx: 100, cy: 100, r: 90, ...paint })
    } else if (sweep > 0.00001) {
      const big = sweep > Math.PI ? 1 : 0
      const outer = `M${pt(90, from)} A90 90 0 ${big} 1 ${pt(90, to)}`
      const inner = hole ? `L${pt(hole, to)} A${hole} ${hole} 0 ${big} 0 ${pt(hole, from)}` : 'L100 100'
      marks.push({ shape: 'path', d: `${outer} ${inner} Z`, ...paint })
    }
    if (sweep > 0.4) {
      const radius = hole ? 71 : 54
      const pos = point(radius, from + sweep / 2)
      captions.push({ index: i, slice: marks.length - 1, ...pos, width: Math.min(hole ? 32 : 56, radius * sweep - 5) })
    }
    from = to
  }
  return { marks, captions }
}
