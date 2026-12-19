import { describe, expect, it } from 'vitest'
import { CHART_KINDS, DEFAULT_CHART_STYLE, sampleChart } from '../../charts/model'
import { chartPlot } from '../../charts/geometry'
import { deserializeObjects, serializeObject } from '../serialization'
import { DoryChart } from './DoryChart'
import { applyColorMap } from './elements'
import { kindOfDoc } from './kinds'

const ctx = { resolveSrc: async (src: string) => src, ensureFonts: async () => undefined }
const svgOf = (chart: DoryChart) => new DOMParser().parseFromString(
  `<svg xmlns="http://www.w3.org/2000/svg">${chart.toSVG()}</svg>`, 'image/svg+xml',
)

describe('DoryChart', () => {
  it.each(CHART_KINDS)('keeps styled %s captions, marker colors and legends through serialization', async (kind) => {
    const spec = sampleChart(kind)
    spec.rows[0].color = '#102030'
    spec.style = { ...DEFAULT_CHART_STYLE, palette: 'ocean', legend: true, values: true, format: 'percent', decimals: 2 }
    const saved = serializeObject(new DoryChart({ chart: spec }))
    const [restored] = await deserializeObjects([saved], ctx)
    expect(serializeObject(restored).chart).toEqual(spec)
    const svg = svgOf(restored as DoryChart)
    expect(svg.querySelector('parsererror')).toBeNull()
    expect(svg.documentElement.outerHTML).toContain('rgb(16,32,48)')
    const labels = [...svg.querySelectorAll('text')].map((n) => n.textContent?.trim())
    expect(labels.filter((s) => s === 'A')).toHaveLength(2)
    expect(labels.some((s) => /\d+\.\d\d%/.test(s ?? ''))).toBe(true)
  })

  it('toggles axes, gridlines and labels independently and keeps circular plots free of axes', () => {
    const spec = sampleChart('bar')
    spec.style = { ...DEFAULT_CHART_STYLE, axes: false, labels: false }
    const chart = new DoryChart({ chart: spec })
    expect(svgOf(chart).querySelector('path, text')).toBeNull()
    chart.set('chart', { ...spec, style: { ...spec.style, grid: true } })
    expect(svgOf(chart).querySelectorAll('path')).toHaveLength(5)
    chart.set('chart', { ...chart.chart, kind: 'pie' })
    expect(svgOf(chart).querySelectorAll('path')).toHaveLength(4)
  })

  it.each(CHART_KINDS)('round-trips %s data and transforms without saving derived shapes', async (kind) => {
    const spec = sampleChart(kind)
    spec.rows[0].label = 'A&B'
    const chart = new DoryChart({ chart: spec, left: 300, top: 200, scaleX: 0.8, angle: 23 })
    const saved = serializeObject(chart)
    expect(saved.type).toBe('dorychart')
    expect(saved.chart).toEqual(spec)
    expect(saved.objects).toBeUndefined()
    const [copy] = await deserializeObjects([saved], ctx)
    expect(copy).toBeInstanceOf(DoryChart)
    expect(serializeObject(copy)).toEqual(saved)
    const svg = svgOf(copy as DoryChart)
    expect(svg.querySelector('parsererror, image')).toBeNull()
    expect(svg.querySelector('text')?.textContent?.trim()).toBe('A&B')
    expect(svg.querySelector('rect, path, circle')).not.toBeNull()
  })

  it('reflects data changes and palette overrides in vector output', () => {
    const chart = new DoryChart({ chart: sampleChart('bar') })
    expect(svgOf(chart).querySelectorAll('rect')).toHaveLength(4)
    applyColorMap(chart, { '#7a64e0': '#00ff00' })
    expect(svgOf(chart).querySelector('rect')?.getAttribute('style')).toContain('rgb(0,255,0)')
    chart.set('chart', { ...chart.chart, kind: 'donut' })
    const svg = svgOf(chart)
    expect(svg.querySelectorAll('path')).toHaveLength(4)
    expect(svg.querySelector('path')?.getAttribute('style')).toContain('rgb(0,255,0)')
    expect(svg.querySelector('rect')).toBeNull()
  })

  it('plots negative values below zero and keeps single points and large inputs finite', () => {
    const { marks } = chartPlot('bar', [-20, 0, 10])
    expect(marks[1]).toMatchObject({ y: expect.closeTo(70.667), height: expect.closeTo(97.333) })
    expect(marks[2]).toMatchObject({ height: 0 })
    expect(marks[3]).toMatchObject({ y: 22, height: expect.closeTo(48.667) })
    expect(chartPlot('line', [0]).marks[1]).toMatchObject({ shape: 'circle', cx: 104 })
    for (const kind of CHART_KINDS) {
      expect(JSON.stringify(chartPlot(kind, [Number.MAX_VALUE, Number.MAX_VALUE]))).not.toMatch(/NaN|Infinity|null/)
    }
  })

  it('leaves legacy SVG charts alone and preserves a damaged chart for recovery', async () => {
    expect(kindOfDoc({ type: 'group', id: 'old', elementId: 'chart-pie' })).toBe('element')
    const bad = { id: 'x', type: 'dorychart', chart: { kind: 'line', rows: [] } }
    const [fallback] = await deserializeObjects([bad], ctx)
    expect(serializeObject(fallback)).toEqual(bad)
  })
})
