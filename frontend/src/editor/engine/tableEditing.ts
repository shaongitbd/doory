import { type Canvas, Point, type TPointerEventInfo, util } from 'fabric'
import { t } from '../strings'
import { cellBounds, cellKey, MAX_CELL_TEXT, nextCell, positionAt, startOf } from '../tables/model'
import type { PageCanvasHost } from './pageCanvas'
import { asDory } from './objects/dory'
import { cellPadding, DoryTable } from './objects/DoryTable'
import { fontStack } from './text/fontStack'

function dividerAt(table: DoryTable, point: Point, zoom: number) {
  for (const axis of ['columns', 'rows'] as const) {
    const tracks = table.table[axis]
    let end = 0
    for (let index = 0; index < tracks.length - 1; index++) {
      end += tracks[index].size
      const distance = (axis === 'columns' ? point.x : point.y) - end
      if (Math.abs(distance) < Math.min(4 / zoom, tracks[index].size / 4, tracks[index + 1].size / 4)) {
        return { axis, index, distance }
      }
    }
  }
  return null
}

/** The input and cell focus ring belong to the canvas wrapper, never to saved artwork. */
export class TableEditing {
  private editing: { input: HTMLTextAreaElement; tableId: string; rowId: string; columnId: string } | null = null

  constructor(private canvas: Canvas, private host: PageCanvasHost, private pageId: string) {}

  pointerDown({ target, scenePoint, transform, e }: TPointerEventInfo<MouseEvent>): void {
    this.stop()
    if (!(target instanceof DoryTable) || asDory(target).locked || this.host.tool !== 'select') return
    const local = target.localPoint(scenePoint)
    target.activeCell = positionAt(target.table, local.x, local.y)
    this.host.onSelectionLive(this.pageId)
    this.canvas.requestRenderAll()
    if (e.button !== 0 || !transform || transform.target !== target || transform.action !== 'drag' || e.altKey || target.group) return
    const divider = dividerAt(target, local, this.canvas.getZoom())
    if (!divider) return
    // Keep Fabric's pointer capture, transform lifecycle and single object:modified history entry.
    const { axis, index, distance } = divider
    const start = startOf(target.table[axis], index)
    transform.action = 'resizeTrack'
    transform.actionHandler = (_event, _transform, x, y) => {
      const point = target.localPoint(new Point(x, y))
      return target.resizeTrack(axis, index, (axis === 'columns' ? point.x : point.y) - start - distance)
    }
  }

  pointerMove({ target, scenePoint, transform }: TPointerEventInfo<MouseEvent>): void {
    if (transform || !(target instanceof DoryTable) || target.group || asDory(target).locked || this.host.tool !== 'select') return
    const divider = dividerAt(target, target.localPoint(scenePoint), this.canvas.getZoom())
    if (divider) this.canvas.setCursor(divider.axis === 'columns' ? 'col-resize' : 'row-resize')
  }

  start(): void {
    const table = this.canvas.getActiveObject()
    if (!(table instanceof DoryTable) || this.host.readOnly || asDory(table).locked) return
    this.stop()
    const input = document.createElement('textarea')
    input.maxLength = MAX_CELL_TEXT
    input.dataset.testid = 'table-cell-input'
    Object.assign(input.style, {
      position: 'absolute', top: '0', left: '0', transformOrigin: 'top left', boxSizing: 'border-box',
      resize: 'none', margin: '0', border: 'none', outline: `2px solid ${this.host.theme.selection}`,
      lineHeight: '1.3', overflowWrap: 'anywhere', zIndex: '1', borderRadius: '0',
    })
    const { row, column } = table.activeCell
    const { rows, columns } = table.table
    this.editing = { input, tableId: asDory(table).id ?? '', rowId: rows[row].id, columnId: columns[column].id }
    this.canvas.wrapperEl.appendChild(input)
    input.value = table.cell().text
    this.place(table)
    input.onblur = () => this.stop()
    input.oninput = () => {
      const active = this.currentTable()
      if (!active) return
      active.setCell({ text: input.value })
      const cell = active.cell()
      this.host.ensureText(cell.fontFamily, cell.bold ? 700 : 400, 'normal', cell.text)
      this.canvas.requestRenderAll()
      this.host.onCommit(this.pageId, { label: t.table.edit, coalesceKey: `${asDory(active).id}:${cellKey(active.table, active.activeCell)}` })
    }
    input.onkeydown = (event) => {
      if (event.isComposing || !['Tab', 'Escape'].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      const active = this.currentTable()
      const next = active && event.key === 'Tab' && nextCell(active.table, active.activeCell, event.shiftKey ? -1 : 1)
      this.stop()
      if (active && next) {
        active.activeCell = next
        this.start()
        this.canvas.requestRenderAll()
        this.host.onSelectionLive(this.pageId)
      }
    }
    input.focus({ preventScroll: true })
    input.select()
  }

  stop(): void {
    if (!this.editing) return
    const { input } = this.editing
    this.editing = null
    input.onblur = null
    input.remove()
  }

  /** A remote edit can rebuild a table or remove the row under the caret. */
  private currentTable(): DoryTable | null {
    const table = this.canvas.getActiveObject()
    const session = this.editing
    if (!session || !(table instanceof DoryTable) || asDory(table).id !== session.tableId || asDory(table).locked) return null
    const row = table.table.rows.findIndex((r) => r.id === session.rowId)
    const column = table.table.columns.findIndex((c) => c.id === session.columnId)
    if (row < 0 || column < 0) return null
    table.activeCell = { row, column }
    return table
  }

  private place(table: DoryTable): void {
    if (!this.editing) return
    const cell = table.cell()
    const { x, y, width, height } = cellBounds(table.table, table.activeCell)
    const matrix = util.multiplyTransformMatrices(this.canvas.viewportTransform, table.calcTransformMatrix())
    const { input } = this.editing
    input.setAttribute('aria-label', `${t.table.cell} ${table.activeCell.row + 1}, ${table.activeCell.column + 1}`)
    Object.assign(input.style, {
      transform: `matrix(${matrix.join(',')}) translate(${x - table.width / 2}px, ${y - table.height / 2}px)`,
      width: `${width}px`, height: `${height}px`, color: cell.color, background: cell.fill,
      fontFamily: fontStack(cell.fontFamily, 'sans-serif'), fontSize: `${cell.fontSize}px`, fontWeight: cell.bold ? 700 : 400,
      textAlign: cell.align, padding: `0 ${cellPadding(cell)}px`,
      paddingTop: `${Math.max(0, (height - cell.fontSize * 1.3 * input.value.split('\n').length) / 2)}px`,
    })
  }

  draw(ctx: CanvasRenderingContext2D, px: number): void {
    if (this.editing) {
      const target = this.currentTable()
      if (target) this.place(target)
      else this.stop()
    }
    const table = this.canvas.getActiveObject()
    if (!(table instanceof DoryTable) || asDory(table).locked) return
    const { x, y, width, height } = cellBounds(table.table, table.activeCell)
    ctx.save()
    ctx.transform(...table.calcTransformMatrix())
    ctx.strokeStyle = this.host.theme.selection
    ctx.lineWidth = 2 * px
    ctx.strokeRect(x - table.width / 2, y - table.height / 2, width, height)
    ctx.restore()
  }
}
