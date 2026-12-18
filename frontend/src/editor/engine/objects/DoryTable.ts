import { classRegistry, FabricObject, Point, Textbox, util } from 'fabric'
import {
  cellBounds, cellKey, extent, positions, readCell, readLayout, trackSize,
  type Axis, type Cell, type CellPosition, type TableLayout,
} from '../../tables/model'
import { fontStack } from '../text/fontStack'

export const cellPadding = (cell: Cell) => Math.min(10, Math.round(cell.fontSize * 0.35))
const INTERNAL_KEYS = new Set(['type', 'table', 'cells', 'labels', 'activeCell'])

/** One transform and one layer. Textboxes are derived for layout and SVG, never added to the canvas. */
export class DoryTable extends FabricObject {
  static override type = 'DoryTable'
  declare table: TableLayout
  activeCell: CellPosition = { row: 0, column: 0 }
  private cells = new Map<string, Cell>()
  private labels = new Map<string, Textbox>()

  constructor(options: Record<string, unknown>) {
    super()
    const layout = readLayout(options.table)
    if (!layout) throw new Error('Invalid table layout')
    const props = Object.fromEntries(Object.entries(options).filter(([key]) => !key.startsWith('cell_') && !INTERNAL_KEYS.has(key)))
    this.setOptions({ ...props, strokeWidth: 0, fill: null, objectCaching: false })
    this.table = layout
    this.set({ width: extent(layout.columns), height: extent(layout.rows) })
    for (const position of positions(layout)) {
      const key = cellKey(layout, position)
      if (options[key]) this.cells.set(key, readCell(options[key], layout))
    }
  }

  override toObject<T extends Record<string, unknown>, K extends string = never>(propertiesToInclude: K[] = []): T {
    return { ...super.toObject(propertiesToInclude as never[]), table: this.table, ...Object.fromEntries(this.cells) } as unknown as T
  }

  cell(at = this.activeCell): Cell {
    return this.cells.get(cellKey(this.table, at)) ?? readCell(null, this.table)
  }

  setCell(patch: Partial<Cell>, at = this.activeCell): void {
    const key = cellKey(this.table, at)
    this.cells.set(key, readCell({ ...this.cell(at), ...patch }, this.table))
    this.labels.delete(key)
    this.set('dirty', true)
  }

  /** Anchor the top left even when the table is rotated. */
  setLayout(layout: TableLayout): void {
    const origin = this.getPositionByOrigin('left', 'top')
    this.table = layout
    this.labels.clear()
    const keys = new Set(Array.from(positions(layout), (at) => cellKey(layout, at)))
    for (const key of this.cells.keys()) if (!keys.has(key)) this.cells.delete(key)
    this.activeCell = {
      row: Math.min(this.activeCell.row, layout.rows.length - 1),
      column: Math.min(this.activeCell.column, layout.columns.length - 1),
    }
    this.set({ width: extent(layout.columns), height: extent(layout.rows), dirty: true })
    this.setPositionByOrigin(origin, 'left', 'top')
    this.setCoords()
  }

  resizeTrack(axis: Axis, index: number, size: number): boolean {
    const tracks = [...this.table[axis]]
    const track = tracks[index]
    if (!track || !Number.isFinite(size) || track.size === trackSize(size)) return false
    tracks[index] = { ...track, size: trackSize(size) }
    this.setLayout({ ...this.table, [axis]: tracks })
    return true
  }

  bakeScale(): void {
    const { rows, columns, fontSize, borderWidth } = this.table
    const sx = Math.abs(this.scaleX)
    const sy = Math.abs(this.scaleY)
    // A corner scales typography too. A side handle only changes the space for wrapping.
    const factor = Math.abs(sx - sy) < 0.001 ? sy : 1
    const scaleFont = (n: number) => Math.max(6, Math.min(256, Math.round(n * factor)))
    for (const [key, cell] of this.cells) this.cells.set(key, { ...cell, fontSize: scaleFont(cell.fontSize) })
    this.set({ scaleX: 1, scaleY: 1 })
    this.setLayout({
      ...this.table, fontSize: scaleFont(fontSize), borderWidth: Math.min(20, borderWidth * factor),
      rows: rows.map((t) => ({ ...t, size: trackSize(t.size * sy) })),
      columns: columns.map((t) => ({ ...t, size: trackSize(t.size * sx) })),
    })
  }

  localPoint(scene: Point): Point {
    return scene.transform(util.invertTransform(this.calcTransformMatrix())).add(new Point(this.width / 2, this.height / 2))
  }

  private label(at: CellPosition, cell: Cell, width: number, height: number): Textbox {
    const key = cellKey(this.table, at)
    let label = this.labels.get(key)
    if (!label) {
      const padding = cellPadding(cell)
      label = new Textbox(cell.text, {
        fontFamily: fontStack(cell.fontFamily, 'sans-serif'), fontSize: cell.fontSize,
        fontWeight: cell.bold ? 700 : 400, fill: cell.color, textAlign: cell.align,
        width: Math.max(1, width - 2 * padding), minWidth: 1, splitByGrapheme: true,
        originX: 'left', originY: 'top', left: padding, strokeWidth: 0, objectCaching: false,
      })
      label.top = Math.max(0, (height - label.height) / 2)
      this.labels.set(key, label)
    }
    return label
  }

  private *frames() {
    for (const at of positions(this.table)) {
      const bounds = cellBounds(this.table, at)
      const cell = this.cell(at)
      const label = cell.text ? this.label(at, cell, bounds.width, bounds.height) : null
      yield { ...bounds, fill: cell.fill, label }
    }
  }

  private borders(): string {
    const { rows, columns, borderWidth } = this.table
    const inset = borderWidth / 2
    const segments = [`M${inset} ${inset}H${this.width - inset}V${this.height - inset}H${inset}Z`]
    let x = 0
    for (const track of columns.slice(0, -1)) {
      x += track.size
      segments.push(`M${x} 0V${this.height}`)
    }
    let y = 0
    for (const track of rows.slice(0, -1)) {
      y += track.size
      segments.push(`M0 ${y}H${this.width}`)
    }
    return segments.join(' ')
  }

  override _render(ctx: CanvasRenderingContext2D): void {
    ctx.save()
    ctx.translate(-this.width / 2, -this.height / 2)
    for (const { x, y, width, height, fill, label } of this.frames()) {
      ctx.fillStyle = fill
      ctx.fillRect(x, y, width, height)
      if (!label) continue
      ctx.save()
      ctx.translate(x, y)
      ctx.beginPath()
      ctx.rect(0, 0, width, height)
      ctx.clip()
      label.render(ctx)
      ctx.restore()
    }
    if (this.table.borderWidth) {
      ctx.lineWidth = this.table.borderWidth
      ctx.strokeStyle = this.table.borderColor
      ctx.stroke(new Path2D(this.borders()))
    }
    ctx.restore()
  }

  override _toSVG(): string[] {
    const parts = ['<g ', 'COMMON_PARTS', `><g transform="translate(${-this.width / 2} ${-this.height / 2})">\n`]
    for (const { x, y, width, height, fill, label } of this.frames()) {
      const frame = `x="${x}" y="${y}" width="${width}" height="${height}"`
      parts.push(`<rect ${frame} fill="${fill}" />\n`)
      if (label) parts.push(`<svg ${frame} overflow="hidden">${label.toSVG()}</svg>\n`)
    }
    const { borderColor, borderWidth } = this.table
    if (borderWidth) parts.push(`<path d="${this.borders()}" fill="none" stroke="${borderColor}" stroke-width="${borderWidth}" />\n`)
    return [...parts, '</g></g>\n']
  }
}

classRegistry.setClass(DoryTable)
