import { describe, expect, it } from 'vitest'
import { CHART_KINDS, CHART_SAMPLES, DEFAULT_CHART_STYLE, MAX_CHART_LABEL, MAX_CHART_ROWS, canPlot, formattedValues, parseChartValue, readChart, sampleChart } from './model'

describe('editable chart data', () => {
  it('validates display settings and row colors independently of the source numbers', () => {
    const rows = [{ id: 'jan', label: 'Jan', value: 10, color: '#001122' }, { id: 'feb', label: 'Feb', value: 20, color: 'url(x)' }]
    const chart = readChart({ kind: 'bar', rows, style: { palette: 'constructor', decimals: 70, grid: true, labels: 1 } })
    expect(chart?.style).toEqual({ ...DEFAULT_CHART_STYLE, grid: true, decimals: 4 })
    expect(chart?.rows[0].color).toBe('#001122')
    expect(chart?.rows[1].color).toBeUndefined()
    expect(readChart({ kind: 'bar', rows })?.style).toBeUndefined()
  })

  it('formats shares without changing the values, overflowing or dividing by zero', () => {
    const style = { ...DEFAULT_CHART_STYLE, format: 'percent' as const, decimals: 2 }
    expect(formattedValues([1, 2], style)).toEqual(['33.33%', '66.67%'])
    expect(formattedValues([Number.MAX_VALUE, Number.MAX_VALUE], style)).toEqual(['50.00%', '50.00%'])
    expect(formattedValues([0, 0], style)).toEqual(['0.00', '0.00'])
    expect(formattedValues([-0.001, 3], style)).toEqual(['0.00', '3.00'])
  })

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

  it('reads a decimal comma like a decimal point, but not both separators at once', () => {
    expect(parseChartValue('12,5')).toBe(12.5)
    expect(parseChartValue('-,75')).toBe(-0.75)
    expect(parseChartValue('1,5e3')).toBe(1500)
    for (const text of [',', '1,234.5', '1.234,5', '1,2,3']) expect(parseChartValue(text)).toBeNull()
  })
})
