import { AlignCenter, AlignLeft, AlignRight, Bold, Grid2X2, PaintBucket, Pencil, Table2, Type } from 'lucide-react'
import { useEditor, useSelection } from '../../context'
import { t } from '../../strings'
import { MIN_TRACK, TABLE_FONTS, type Cell } from '../../tables/model'
import { ColorPicker } from '../../ui/ColorPicker'
import { NumberField } from '../../ui/NumberField'
import { Field, PopoverTool, ToolButton } from '../parts'
import ed from '../../chrome/ed.module.css'
import styles from '../../tables/table.module.css'

function Color({ label, color, onChange, text }: { label: string; color: string; onChange: (color: string) => void; text?: boolean }) {
  const Icon = text ? Type : PaintBucket
  return (
    <PopoverTool label={label} flush trigger={<Icon size={20} style={{ borderBottom: `3px solid ${color}` }} />}>
      <ColorPicker value={color} allowAlpha={false} onChange={onChange} />
    </PopoverTool>
  )
}

export function TableSection() {
  const editor = useEditor()
  useSelection()
  const api = editor.tables
  const target = api.selected()
  if (!target) return null
  const layout = target.table
  const { row, column } = target.activeCell
  const cell = target.cell()
  const alignments = [
    ['left', t.toolbar.alignLeft, AlignLeft],
    ['center', t.toolbar.alignCenter, AlignCenter],
    ['right', t.toolbar.alignRight, AlignRight],
  ] as const

  return (
    <>
      <ToolButton label={t.table.edit} onClick={() => editor.activeView()?.tableEditing.start()}><Pencil size={16} /></ToolButton>
      <PopoverTool label={t.table.structure} testId="table-structure" width={248} trigger={<Table2 size={18} />}>
        {(close) => (
          <div className={styles.actions}>
            <NumberField label={t.table.rowHeight} showLabel value={layout.rows[row].size} min={MIN_TRACK} max={4096} onChange={(n) => api.resize('rows', n)} />
            <NumberField label={t.table.columnWidth} showLabel value={layout.columns[column].size} min={MIN_TRACK} max={4096} onChange={(n) => api.resize('columns', n)} />
            {api.actions().map(({ id, label, disabled, onSelect }) => (
              <button type="button" key={id} data-testid={id} className={ed.btn} disabled={disabled} onClick={() => { onSelect(); close() }}>{label}</button>
            ))}
          </div>
        )}
      </PopoverTool>
      <Color label={t.table.fill} color={cell.fill} onChange={(fill) => api.style({ fill })} />
      <PopoverTool label={t.table.borders} testId="table-borders" trigger={<Grid2X2 size={17} />}>
        <NumberField label={t.table.borderWidth} showLabel min={0} max={20} decimals={1} value={layout.borderWidth} onChange={(borderWidth) => api.borders({ borderWidth })} />
        <Field label={t.table.borderColor}>
          <ColorPicker value={layout.borderColor} allowAlpha={false} onChange={(borderColor) => api.borders({ borderColor })} />
        </Field>
      </PopoverTool>
      <PopoverTool label={t.table.style} testId="table-type" width={230} trigger={<span className={ed.textButton}>{cell.fontFamily} · {cell.fontSize}</span>}>
        <div className={styles.actions}>
          <Field label={t.toolbar.font}>
            <select aria-label={t.toolbar.font} value={cell.fontFamily} onChange={(e) => api.style({ fontFamily: e.target.value as Cell['fontFamily'] })}>
              {TABLE_FONTS.map((font) => <option key={font} value={font}>{font}</option>)}
            </select>
          </Field>
          <NumberField label={t.toolbar.fontSize} showLabel min={6} max={256} value={cell.fontSize} onChange={(fontSize) => api.style({ fontSize })} />
        </div>
      </PopoverTool>
      <Color label={t.toolbar.textColor} color={cell.color} text onChange={(color) => api.style({ color })} />
      <ToolButton label={t.toolbar.bold} pressed={cell.bold} onClick={() => api.style({ bold: !cell.bold })}><Bold size={16} /></ToolButton>
      {alignments.map(([align, label, Icon]) => (
        <ToolButton key={align} label={label} pressed={cell.align === align} onClick={() => api.style({ align })}><Icon size={16} /></ToolButton>
      ))}
    </>
  )
}
