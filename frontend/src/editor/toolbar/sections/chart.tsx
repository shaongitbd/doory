import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChartColumn, ChartLine, ChartNoAxesCombined, ChartPie, Donut, Plus, Trash2, X } from 'lucide-react'
import { newId } from '@/lib/document'
import { CHART_SIZE } from '../../charts/geometry'
import { CHART_KINDS, MAX_CHART_LABEL, MAX_CHART_ROWS, canPlot, parseChartValue, readChart, type ChartRow, type ChartSpec } from '../../charts/model'
import { useEditor, useSelection } from '../../context'
import { DoryChart } from '../../engine/objects/DoryChart'
import { t } from '../../strings'
import { PopoverTool } from '../parts'
import { ElementSection } from './shapes'
import ed from '../../chrome/ed.module.css'
import styles from './chart.module.css'

const icons = { bar: ChartColumn, line: ChartLine, pie: ChartPie, donut: Donut }

/** On narrow screens the open popover can cover the selected chart. */
function Preview({ chart, colorMap }: { chart: ChartSpec; colorMap: unknown }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, CHART_SIZE, CHART_SIZE)
    const preview = new DoryChart({ chart, colorMap, left: CHART_SIZE / 2, top: CHART_SIZE / 2 })
    preview.render(ctx)
    return () => preview.dispose()
  }, [chart, colorMap])
  return <canvas ref={ref} width={CHART_SIZE} height={CHART_SIZE} className={styles.preview} aria-hidden="true" />
}

function ChartEditor({ chart, colorMap, close }: { chart: ChartSpec; colorMap: unknown; close: () => void }) {
  const editor = useEditor()
  const { kind, rows } = chart
  const [draft, setDraft] = useState<{ id: string; text: string } | null>(null)
  const [error, setError] = useState<'slices' | 'number' | null>(null)
  const lastLabel = useRef<HTMLInputElement>(null)
  const adding = useRef(false)

  useLayoutEffect(() => {
    if (adding.current) {
      lastLabel.current?.focus()
      adding.current = false
    }
  }, [rows.length])

  function update(next: ChartSpec, cell?: string) {
    if (!canPlot(next.kind, next.rows)) {
      setError('slices')
      return
    }
    setError(null)
    editor.style.setChart(next, cell)
  }

  function edit(row: ChartRow, patch: Partial<ChartRow>, column: 'label' | 'value') {
    update({ kind, rows: rows.map((r) => r.id === row.id ? { ...r, ...patch } : r) }, `${row.id}:${column}`)
  }

  function changeValue(row: ChartRow, text: string) {
    setDraft({ id: row.id, text })
    const value = parseChartValue(text)
    if (value === null) setError('number')
    else edit(row, { value }, 'value')
  }

  const full = rows.length >= MAX_CHART_ROWS
  return (
    <div className={styles.editor}>
      <div className={styles.header}>
        <Preview chart={chart} colorMap={colorMap} />
        <div className={styles.types}>
          <div className={styles.title}>
            <strong>{t.drawers.chartNames[kind]}</strong>
            <button type="button" className={`${ed.btn} ${ed.iconOnly}`} aria-label={t.dialog.close} onClick={close}><X size={17} /></button>
          </div>
          <div role="group" aria-label={t.chart.type} className={styles.switcher}>
            {CHART_KINDS.map((type) => {
              const Icon = icons[type]
              return (
                <button key={type} type="button" className={`${ed.toolBtn} ${type === kind ? ed.active : ''}`}
                  aria-label={t.drawers.chartNames[type]} title={t.drawers.chartNames[type]} aria-pressed={type === kind}
                  onClick={() => update({ kind: type, rows })}>
                  <Icon size={19} aria-hidden="true" />
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <div className={`${styles.row} ${styles.columns}`} aria-hidden="true"><span>{t.chart.label}</span><span>{t.chart.value}</span></div>
      <div className={styles.rows}>
        {rows.map((row, i) => (
          <div key={row.id} className={styles.row}>
            <input ref={i === rows.length - 1 ? lastLabel : undefined} className={ed.propInput} aria-label={`${t.chart.label} ${i + 1}`}
              value={row.label} maxLength={MAX_CHART_LABEL} onChange={(e) => edit(row, { label: e.target.value }, 'label')} />
            <input className={ed.propInput} aria-label={`${t.chart.value} ${i + 1}`} inputMode="decimal"
              aria-invalid={draft?.id === row.id && !!error} value={draft?.id === row.id ? draft.text : String(row.value)}
              onChange={(e) => changeValue(row, e.target.value)}
              onBlur={() => { setDraft(null); setError(null) }} />
            <button type="button" className={`${ed.toolBtn} ${ed.dangerBtn}`} aria-label={`${t.chart.remove} ${i + 1}`}
              disabled={rows.length === 1} onClick={() => update({ kind, rows: rows.filter((r) => r.id !== row.id) })}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      {error || full ? <p role="status" className={styles.message}>{error ? t.chart[error] : t.chart.limit}</p> : null}
      <button type="button" disabled={full} className={`${ed.btn} ${styles.add}`} onClick={() => {
        adding.current = true
        update({ kind, rows: [...rows, { id: newId(), label: '', value: 1 }] })
      }}><Plus size={16} aria-hidden="true" />{t.chart.add}</button>
    </div>
  )
}

export function ChartSection() {
  const selection = useSelection()
  const object = selection.objects[0]
  const chart = readChart(object?.chart)
  if (!chart) return null
  return (
    <>
      <PopoverTool label={t.chart.edit} width={340} testId="ed-chart-data" disabled={selection.locked}
        trigger={<span className={styles.trigger}><ChartNoAxesCombined size={18} aria-hidden="true" /><span className={ed.toolText}>{t.chart.edit}</span></span>}>
        {(close) => <ChartEditor key={object.id} chart={chart} colorMap={object.colorMap} close={close} />}
      </PopoverTool>
      <ElementSection />
    </>
  )
}
