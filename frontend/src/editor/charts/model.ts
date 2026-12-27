import { newId } from '@/lib/document'

export const CHART_KINDS = ['bar', 'line', 'pie', 'donut'] as const
export type ChartKind = typeof CHART_KINDS[number]

export const CHART_SAMPLES: Record<ChartKind, readonly number[]> = {
  bar: [40, 70, 55, 90],
  line: [20, 55, 40, 80, 65],
  pie: [45, 30, 25],
  donut: [50, 30, 20],
}

export const MAX_CHART_ROWS = 100
export const MAX_CHART_LABEL = 100

export interface ChartRow {
  id: string
  label: string
  value: number
  color?: string
}

export const CHART_PALETTES = {
  doory: ['#7a64e0', '#ffa9b9', '#2b1c17', '#ffd36e', '#6fbf98'],
  ocean: ['#176b87', '#42b3ad', '#243f71', '#83d2cf', '#578bcd'],
  sunset: ['#c03a61', '#f58050', '#733f80', '#f6c85c', '#a65039'],
  forest: ['#206052', '#8dab52', '#224352', '#e4b451', '#499c89'],
} as const

export type ChartPalette = keyof typeof CHART_PALETTES
export interface ChartStyle {
  palette: ChartPalette
  labels: boolean
  values: boolean
  legend: boolean
  axes: boolean
  grid: boolean
  format: 'number' | 'percent'
  decimals: number
}

export const DEFAULT_CHART_STYLE: ChartStyle = {
  palette: 'doory', labels: true, values: false, legend: false, axes: true, grid: false, format: 'number', decimals: 0,
}

export interface ChartSpec {
  kind: ChartKind
  rows: readonly ChartRow[]
  style?: ChartStyle
}

function readStyle(raw: Partial<ChartStyle>): ChartStyle {
  const style = { ...DEFAULT_CHART_STYLE }
  for (const key of ['labels', 'values', 'legend', 'axes', 'grid'] as const) {
    if (typeof raw[key] === 'boolean') style[key] = raw[key]
  }
  if (typeof raw.palette === 'string' && Object.hasOwn(CHART_PALETTES, raw.palette)) style.palette = raw.palette
  if (raw.format === 'percent') style.format = 'percent'
  if (typeof raw.decimals === 'number' && Number.isInteger(raw.decimals)) style.decimals = Math.max(0, Math.min(4, raw.decimals))
  return style
}

/** Scale before summing to avoid overflow even for very large positive inputs. */
export function formattedValues(values: readonly number[], style: ChartStyle): string[] {
  const max = Math.max(...values)
  const percent = style.format === 'percent' && max > 0 && values.every((v) => v >= 0)
  const total = percent ? values.reduce((sum, value) => sum + value / max, 0) : 1
  return values.map((value) => {
    const n = percent ? (value / max) / total * 100 : value
    const fixed = n.toFixed(style.decimals)
    const label = Number(fixed) === 0 ? (0).toFixed(style.decimals) : fixed
    return percent ? label + '%' : label
  })
}

export function sampleChart(kind: ChartKind): ChartSpec {
  return {
    kind,
    rows: CHART_SAMPLES[kind].map((value, i) => ({ id: newId(), label: String.fromCharCode(65 + i), value })),
  }
}

/** A pie needs a positive total. Never discard a row or change its sign to make a type switch work. */
export function canPlot(kind: ChartKind, rows: readonly ChartRow[]): boolean {
  if (rows.length === 0 || rows.length > MAX_CHART_ROWS || rows.some((r) => !Number.isFinite(r.value))) return false
  if (kind === 'bar' || kind === 'line') return true
  return rows.every((r) => r.value >= 0) && rows.some((r) => r.value > 0)
}

/** Empty and partially typed values stay in the editor until they are a complete number. */
export function parseChartValue(text: string): number | null {
  // A decimal comma reads the same as a point, as in NumberField; text with both separators stays invalid.
  const trimmed = text.trim().replace(',', '.')
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

/** Validate document data at the boundary and keep snapshots independent of live edits. */
export function readChart(input: unknown): ChartSpec | null {
  if (!input || typeof input !== 'object') return null
  const { kind, rows, style } = input as Partial<ChartSpec>
  if (!kind || !CHART_KINDS.includes(kind) || !Array.isArray(rows) || rows.length > MAX_CHART_ROWS) return null
  const ids = new Set<string>()
  const data: ChartRow[] = []
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id || row.id.length > 100 || ids.has(row.id)) return null
    if (typeof row.label !== 'string' || row.label.length > MAX_CHART_LABEL || !Number.isFinite(row.value)) return null
    ids.add(row.id)
    const item: ChartRow = { id: row.id, label: row.label, value: row.value }
    if (typeof row.color === 'string' && /^#[\da-f]{6}([\da-f]{2})?$/i.test(row.color)) item.color = row.color
    data.push(item)
  }
  if (!canPlot(kind, data)) return null
  const chart: ChartSpec = { kind, rows: data }
  if (style && typeof style === 'object') chart.style = readStyle(style)
  return chart
}
