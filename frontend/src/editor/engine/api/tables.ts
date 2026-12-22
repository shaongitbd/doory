import { t } from '../../strings'
import { cellKey, changeTracks, createTable, MAX_COLUMNS, MAX_ROWS, trackLimit, type Axis, type Cell, type TableLayout } from '../../tables/model'
import type { EditorEngine } from '../editor'
import { asDory } from '../objects/dory'
import { DoryTable } from '../objects/DoryTable'

export class TableApi {
  constructor(private readonly engine: EditorEngine) {}

  async insert(rows: number, columns: number): Promise<void> {
    if (!Number.isInteger(rows) || rows < 1 || rows > MAX_ROWS || !Number.isInteger(columns) || columns < 1 || columns > MAX_COLUMNS) return
    const { width, height } = this.engine.pageSizeOf(this.engine.state.activePageId)
    const { x, y } = this.engine.insert.center()
    const table = new DoryTable({ table: createTable(rows, columns, width, height), left: x, top: y })
    await this.engine.insert.add([table], t.table.add)
  }

  selected(): DoryTable | null {
    const objects = this.engine.selectedObjects()
    const table = objects[0]
    return objects.length === 1 && table instanceof DoryTable ? table : null
  }

  private update(label: string, change: (table: DoryTable) => void, continuous?: string): void {
    const table = this.selected()
    if (!table || this.engine.readOnly || asDory(table).locked) return
    const coalesceKey = continuous ? `${asDory(table).id}:${cellKey(table.table, table.activeCell)}:${continuous}` : undefined
    change(table)
    table.canvas?.requestRenderAll()
    this.engine.commitActive({ label, coalesceKey })
  }

  style(patch: Partial<Omit<Cell, 'text'>>): void {
    this.update(t.table.style, (table) => {
      table.setCell(patch)
      const cell = table.cell()
      this.engine.ensureText(cell.fontFamily, cell.bold ? 700 : 400, 'normal', cell.text)
    }, patch.fill ? 'fill' : patch.color ? 'color' : patch.fontSize ? 'fontSize' : undefined)
  }

  borders(patch: Partial<Pick<TableLayout, 'borderColor' | 'borderWidth'>>): void {
    this.update(t.table.borders, (table) => table.setLayout({ ...table.table, ...patch }), patch.borderColor ? 'borderColor' : 'borderWidth')
  }

  resize(axis: Axis, size: number): void {
    this.update(t.table.resize, (table) => table.resizeTrack(axis, axis === 'rows' ? table.activeCell.row : table.activeCell.column, size), axis)
  }

  actions() {
    const table = this.selected()
    if (!table) return []
    const item = (axis: Axis, action: 'before' | 'after' | 'remove', label: string) => {
      const count = table.table[axis].length
      return {
        id: `table-${axis}-${action}`, label,
        disabled: action === 'remove' ? count === 1 : count >= trackLimit(axis),
        onSelect: () => this.update(label, (target) => {
          const key = axis === 'rows' ? 'row' : 'column'
          const index = target.activeCell[key]
          const next = changeTracks(target.table, axis, index, action)
          if (next === target.table) return
          target.setLayout(next)
          if (action === 'after') target.activeCell = { ...target.activeCell, [key]: index + 1 }
        }),
      }
    }
    return [
      item('rows', 'before', t.table.rowBefore), item('rows', 'after', t.table.rowAfter),
      item('columns', 'before', t.table.columnBefore), item('columns', 'after', t.table.columnAfter),
      item('rows', 'remove', t.table.removeRow), item('columns', 'remove', t.table.removeColumn),
    ]
  }
}
