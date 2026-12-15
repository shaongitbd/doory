import { useState } from 'react'
import { ChevronDown, Table2 } from 'lucide-react'
import { useEditor } from '../context'
import { t } from '../strings'
import { MAX_COLUMNS, MAX_ROWS } from '../tables/model'
import ed from '../chrome/ed.module.css'
import styles from '../tables/table.module.css'

export function TablePicker({ close }: { close: () => void }) {
  const editor = useEditor()
  const [rows, setRows] = useState('3')
  const [columns, setColumns] = useState('3')
  const [preview, setPreview] = useState<{ rows: number; columns: number } | null>(null)
  const insert = (r: number, c: number) => {
    void editor.tables.insert(r, c)
    close()
  }
  const selected = preview ?? { rows: Number(rows), columns: Number(columns) }
  return (
    <details className={styles.picker}>
      <summary><Table2 size={18} />{t.kinds.table}<ChevronDown size={16} /></summary>
      <p>{t.table.hint}</p>
      <div className={styles.grid} onPointerLeave={() => setPreview(null)} onBlur={() => setPreview(null)}>
        {Array.from({ length: 40 }, (_, i) => {
          const r = Math.floor(i / 8) + 1
          const c = i % 8 + 1
          const highlight = () => setPreview({ rows: r, columns: c })
          return (
            <button key={i} type="button" aria-label={`${t.table.rows} ${r}, ${t.table.columns} ${c}`}
              data-testid={`table-size-${r}-${c}`} data-active={r <= selected.rows && c <= selected.columns}
              onPointerEnter={highlight} onFocus={highlight} onClick={() => insert(r, c)} />
          )
        })}
      </div>
      <form onSubmit={(event) => { event.preventDefault(); insert(Number(rows), Number(columns)) }}>
        <div className={styles.fields}>
          <label>{t.table.rows}<input type="number" min={1} max={MAX_ROWS} required value={rows} onChange={(e) => setRows(e.target.value)} /></label>
          <label>{t.table.columns}<input type="number" min={1} max={MAX_COLUMNS} required value={columns} onChange={(e) => setColumns(e.target.value)} /></label>
        </div>
        <button type="submit" className={`${ed.btn} ${ed.primary}`}>{t.table.add}</button>
      </form>
    </details>
  )
}
