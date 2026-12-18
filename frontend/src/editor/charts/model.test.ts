import { describe, expect, it } from 'vitest'
import { CHART_KINDS, CHART_SAMPLES, MAX_CHART_LABEL, MAX_CHART_ROWS, canPlot, parseChartValue, readChart, sampleChart } from './model'

describe('editable chart data', () => {
  it.each(CHART_KINDS)('round-trips %s labels, values and independent row ids', (kind) => {
    const chart = sampleChart(kind)
    expect(chart.rows.map((r) => r.value)).toEqual(CHART_SAMPLES[kind])
    expect(sampleChart(kind).rows[0].id).not.toEqual(chart.rows[0].id)
    chart.rows[0].label = 'Sales <Q1> & 费用'
    const copy = readChart(JSON.parse(JSON.stringify(chart)))
    expect(copy).toEqual(chart)
    expect(readChart(chart)?.rows[0]).not.toBe(chart.rows[0])
  })

  it('keeps rows intact when moving between compatible types', () => {
    const { rows } = sampleChart('bar')
    for (const kind of CHART_KINDS) expect(readChart({ kind, rows })).toEqual({ kind, rows })
    rows[0].value = -3.25
    expect(canPlot('line', rows)).toBe(true)
    expect(canPlot('pie', rows)).toBe(false)
    expect(rows[0].value).toBe(-3.25)
    const zeros = rows.map((row) => ({ ...row, value: 0 }))
    expect(canPlot('donut', zeros)).toBe(false)
    expect(canPlot('bar', zeros)).toBe(true)
    expect(canPlot('donut', [...zeros, { id: 'last', label: '', value: 1 }])).toBe(true)
  })

  it('rejects unknown types, duplicate ids, invalid numbers and oversized input', () => {
    const row = sampleChart('bar').rows[0]
    expect(readChart({ kind: 'area', rows: [row] })).toBeNull()
    for (const rows of [[], [null], [row, row], [{ ...row, id: '' }], [{ ...row, value: '2' }],
      [{ ...row, value: Infinity }], [{ ...row, label: 'x'.repeat(MAX_CHART_LABEL + 1) }],
      Array.from({ length: MAX_CHART_ROWS + 1 }, (_, i) => ({ ...row, id: String(i) }))]) {
      expect(readChart({ kind: 'bar', rows })).toBeNull()
    }
  })

  it('distinguishes zero and decimals from incomplete or invalid input', () => {
    expect(parseChartValue(' 0 ')).toBe(0)
    expect(parseChartValue('-.75')).toBe(-0.75)
    expect(parseChartValue('2e3')).toBe(2000)
    for (const text of ['', ' ', '-', '.', '3e', '1e999', '0xf', '3x', 'NaN']) expect(parseChartValue(text)).toBeNull()
  })
})
