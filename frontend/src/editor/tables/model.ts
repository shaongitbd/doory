import { newId } from '@/lib/document'

export const MAX_ROWS = 30
export const MAX_COLUMNS = 16
export const MAX_CELL_TEXT = 2000
export const MIN_TRACK = 16
export const TABLE_FONTS = ['Inter', 'Plus Jakarta Sans', 'Nunito', 'Fraunces', 'Caveat'] as const

export interface Track {
  id: string
  size: number
}

export type Axis = 'rows' | 'columns'
export interface CellPosition {
  row: number
  column: number
}

export interface TableLayout {
  version: 1
  rows: Track[]
  columns: Track[]
  fontSize: number
  borderColor: string
  borderWidth: number
}

export interface Cell {
  text: string
  align: 'left' | 'center' | 'right'
  fill: string
  color: string
  fontFamily: typeof TABLE_FONTS[number]
  fontSize: number
  bold: boolean
}

export const trackLimit = (axis: Axis) => axis === 'rows' ? MAX_ROWS : MAX_COLUMNS
export const trackSize = (size: number) => Math.max(MIN_TRACK, Math.min(4096, Math.round(size)))
export const extent = (tracks: Track[]) => tracks.reduce((sum, track) => sum + track.size, 0)
export const startOf = (tracks: Track[], index: number) => extent(tracks.slice(0, index))

export function createTable(rows: number, columns: number, width: number, height: number): TableLayout {
  const tracks = (length: number, size: number) => Array.from({ length }, () => ({ id: newId(), size: trackSize(size) }))
  const fontSize = Math.max(8, Math.min(96, Math.round(Math.min(width / 32, height / 28, height * 0.38 / rows, width * 0.23 / columns))))
  return {
    version: 1,
    rows: tracks(rows, Math.min(height * 0.8 / rows, fontSize * 2.6)),
    columns: tracks(columns, width * 0.8 / columns),
    fontSize,
    borderColor: '#64748b',
    borderWidth: Math.max(1, Math.round(fontSize / 14)),
  }
}

function validTracks(value: unknown, max: number): value is Track[] {
  return Array.isArray(value) && value.length > 0 && value.length <= max &&
    value.every((t) => t && typeof t.id === 'string' && /^[\w-]{1,64}$/.test(t.id) &&
      Number.isFinite(t.size) && t.size >= MIN_TRACK && t.size <= 4096) &&
    new Set(value.map((t) => t.id)).size === value.length
}

const color = (value: unknown, fallback: string) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback
const size = (value: unknown, fallback: number) => typeof value === 'number' && value >= 6 && value <= 256 ? value : fallback

export function readLayout(value: unknown): TableLayout | null {
  const layout = value as Partial<TableLayout> | null
  if (layout?.version !== 1 || !validTracks(layout.rows, MAX_ROWS) || !validTracks(layout.columns, MAX_COLUMNS)) return null
  return {
    version: 1, rows: layout.rows, columns: layout.columns, fontSize: size(layout.fontSize, 16),
    borderWidth: typeof layout.borderWidth === 'number' && layout.borderWidth >= 0 && layout.borderWidth <= 20 ? layout.borderWidth : 1,
    borderColor: color(layout.borderColor, '#64748b'),
  }
}

export function readCell(value: unknown, layout: TableLayout): Cell {
  const cell = (value ?? {}) as Partial<Cell>
  return {
    text: typeof cell.text === 'string' ? cell.text.slice(0, MAX_CELL_TEXT) : '',
    align: cell.align === 'center' || cell.align === 'right' ? cell.align : 'left',
    color: color(cell.color, '#1e293b'), fill: color(cell.fill, '#ffffff'),
    bold: cell.bold === true,
    fontSize: size(cell.fontSize, layout.fontSize),
    fontFamily: cell.fontFamily && TABLE_FONTS.includes(cell.fontFamily) ? cell.fontFamily : 'Inter',
  }
}

// One sparse property per populated cell. Doory's Y.Map merges properties independently.
// Stable track IDs keep each value attached to its cell across insertions and deletions.
export function cellKey(layout: TableLayout, { row, column }: CellPosition): string {
  const id = layout.rows[row].id
  return `cell_${id.length}_${id}_${layout.columns[column].id}`
}

export function* positions(layout: TableLayout): Generator<CellPosition> {
  for (let row = 0; row < layout.rows.length; row++) {
    for (let column = 0; column < layout.columns.length; column++) yield { row, column }
  }
}

export function cellBounds(layout: TableLayout, { row, column }: CellPosition) {
  return {
    x: startOf(layout.columns, column), y: startOf(layout.rows, row),
    width: layout.columns[column].size, height: layout.rows[row].size,
  }
}

function indexAt(tracks: Track[], offset: number): number {
  let end = 0
  for (const [index, track] of tracks.entries()) {
    end += track.size
    if (offset < end) return index
  }
  return tracks.length - 1
}

export function positionAt(layout: TableLayout, x: number, y: number): CellPosition {
  return { row: indexAt(layout.rows, y), column: indexAt(layout.columns, x) }
}

export function nextCell(layout: TableLayout, { row, column }: CellPosition, step: number): CellPosition | null {
  const count = layout.columns.length
  const index = row * count + column + step
  return index < 0 || index >= count * layout.rows.length ? null : { row: Math.floor(index / count), column: index % count }
}

export function changeTracks(layout: TableLayout, axis: Axis, index: number, action: 'before' | 'after' | 'remove'): TableLayout {
  const tracks = [...layout[axis]]
  if (!tracks[index]) return layout
  if (action === 'remove') {
    if (tracks.length === 1) return layout
    tracks.splice(index, 1)
  } else {
    if (tracks.length >= trackLimit(axis)) return layout
    tracks.splice(index + Number(action === 'after'), 0, { id: newId(), size: tracks[index].size })
  }
  return { ...layout, [axis]: tracks }
}
