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
}

export interface ChartSpec {
  kind: ChartKind
  rows: readonly ChartRow[]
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
  const trimmed = text.trim()
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

/** Validate document data at the boundary and keep snapshots independent of live edits. */
export function readChart(input: unknown): ChartSpec | null {
  if (!input || typeof input !== 'object') return null
  const { kind, rows } = input as Partial<ChartSpec>
  if (!kind || !CHART_KINDS.includes(kind) || !Array.isArray(rows) || rows.length > MAX_CHART_ROWS) return null
  const ids = new Set<string>()
  const data: ChartRow[] = []
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id || row.id.length > 100 || ids.has(row.id)) return null
    if (typeof row.label !== 'string' || row.label.length > MAX_CHART_LABEL || !Number.isFinite(row.value)) return null
    ids.add(row.id)
    data.push({ id: row.id, label: row.label, value: row.value })
  }
  return canPlot(kind, data) ? { kind, rows: data } : null
}
