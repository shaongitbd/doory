import { Point } from 'fabric'
import * as Y from 'yjs'
import { createBlankDocument } from '@/lib/document'
import { writeChanges } from '../../collab/diff'
import { readDocument, rootsOf, writeDocument } from '../../collab/schema'
import {
  cellKey, changeTracks, createTable, extent, MAX_CELL_TEXT, MAX_COLUMNS, MAX_ROWS,
  MIN_TRACK, nextCell, positionAt, readCell, readLayout,
} from '../../tables/model'
import { fontsInObjects } from '../docOps'
import { deserializeObjects, serializeObject } from '../serialization'
import { bakeInPlace } from './bake'
import { DoryTable } from './DoryTable'
import { kindOfDoc, kindOfLive } from './kinds'

const load = { resolveSrc: async (s: string) => s, ensureFonts: async () => undefined }
const create = () => new DoryTable({ table: createTable(2, 3, 800, 600), left: 400, top: 300 })

describe('editable table', () => {
  it('serializes sparse cells, fonts and borders without selection state and reopens as a table', async () => {
    const table = create()
    table.activeCell = { row: 1, column: 2 }
    table.setCell({ text: 'Tea & <cake>', align: 'center', bold: true, fontFamily: 'Nunito', fill: '#dbeafe' })
    table.setLayout({ ...table.table, borderWidth: 3 })
    const saved = serializeObject(table)
    expect(kindOfDoc(saved)).toBe('table')
    expect(saved).not.toHaveProperty('activeCell')
    expect(saved).not.toHaveProperty('objects')
    expect(Object.keys(saved).filter((key) => key.startsWith('cell_'))).toHaveLength(1)
    expect(fontsInObjects([saved])).toEqual([expect.objectContaining({ family: 'Nunito', weight: '700' })])
    const [loaded] = await deserializeObjects([JSON.parse(JSON.stringify(saved))], load)
    expect(kindOfLive(loaded)).toBe('table')
    expect(serializeObject(loaded)).toEqual(saved)
    expect(loaded.toSVG()).toContain('Tea &amp; &lt;cake&gt;')
    expect(loaded.toSVG()).toContain('stroke-width="3"')
  })

  it('retains values and formatting by stable cell ID when tracks move and drops deleted values', () => {
    const table = create()
    table.setCell({ text: 'delete' })
    table.setCell({ text: 'keep', bold: true, color: '#ff0000' }, { row: 1, column: 1 })
    const prev = serializeObject(table)
    table.setLayout(changeTracks(table.table, 'rows', 0, 'remove'))
    table.setLayout(changeTracks(table.table, 'columns', 0, 'before'))
    expect(table.cell({ row: 0, column: 2 })).toMatchObject({ text: 'keep', bold: true, color: '#ff0000' })
    expect(table.cell().text).toBe('')
    expect(JSON.stringify(serializeObject(table))).not.toContain('delete')
    expect(JSON.stringify(prev)).toContain('delete')
    expect(changeTracks(table.table, 'rows', 0, 'remove')).toBe(table.table)
    const full = createTable(MAX_ROWS, MAX_COLUMNS, 800, 600)
    expect(changeTracks(full, 'rows', 0, 'after')).toBe(full)
    expect(changeTracks(full, 'columns', 1, 'before')).toBe(full)
  })

  it('handles rotated hit tests, unequal widths, tab boundaries and anchored resizing', () => {
    const table = create()
    table.set({ angle: 35 })
    const start = table.getPositionByOrigin('left', 'top')
    table.resizeTrack('columns', 0, 90)
    table.resizeTrack('rows', 1, -3)
    expect(table.table.rows[1].size).toBe(MIN_TRACK)
    expect(table.getPositionByOrigin('left', 'top').distanceFrom(start)).toBeLessThan(1e-6)
    const p = table.localPoint(new Point(92 - table.width / 2, 5 - table.height / 2).transform(table.calcTransformMatrix()))
    expect(positionAt(table.table, p.x, p.y)).toEqual({ row: 0, column: 1 })
    expect(nextCell(table.table, { row: 1, column: 0 }, -1)).toEqual({ row: 0, column: 2 })
    expect(nextCell(table.table, { row: 1, column: 2 }, 1)).toBeNull()
    expect(nextCell(table.table, { row: 0, column: 0 }, -1)).toBeNull()
    table.setCell({ text: 'A', fontSize: 15 })
    table.set({ scaleX: 2, scaleY: 2 })
    bakeInPlace(table)
    expect(table.width).toBe(extent(table.table.columns))
    expect(table.scaleX).toBe(1)
    expect(table.cell().fontSize).toBe(30)
  })

  it('rejects invalid axes, clamps text and only accepts safe styles for SVG', () => {
    const layout = createTable(2, 3, 800, 600)
    for (const rows of [[], null, [null], [{ id: 'x', size: Infinity }], [layout.rows[0], layout.rows[0]]]) {
      expect(readLayout({ ...layout, rows })).toBeNull()
    }
    const cell = readCell({ text: 'x'.repeat(3000), fill: 'url(#unsafe)', fontFamily: 'unknown', fontSize: -1 }, layout)
    expect(cell.text).toHaveLength(MAX_CELL_TEXT)
    expect(cell).toMatchObject({ fill: '#ffffff', fontFamily: 'Inter', fontSize: layout.fontSize })
  })

  it('merges concurrent edits to different cells through the document collaboration schema', () => {
    const table = create()
    const doc = createBlankDocument(800, 600)
    doc.pages[0].objects = [serializeObject(table)]
    const a = new Y.Doc(), b = new Y.Doc()
    writeDocument(a, doc)
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
    for (const [column, peer] of [a, b].entries()) {
      const changed = structuredClone(doc)
      const key = cellKey(table.table, { row: 0, column })
      changed.pages[0].objects[0][key] = { ...table.cell(), text: ['Tea', 'AED 5'][column] }
      writeChanges(rootsOf(peer), doc, changed)
    }
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
    for (const peer of [a, b]) {
      const merged = readDocument(rootsOf(peer), null)!
      const result = new DoryTable(merged.pages[0].objects[0])
      expect(result.cell().text).toBe('Tea')
      expect(result.cell({ row: 0, column: 1 }).text).toBe('AED 5')
      peer.destroy()
    }
  })
})
