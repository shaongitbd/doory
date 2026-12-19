import { Circle, classRegistry, FabricObject, FabricText, Path, Rect } from 'fabric'
import { CHART_SIZE, INK, chartPlot, rowColor, type ChartMark } from '../../charts/geometry'
import { DEFAULT_CHART_STYLE, formattedValues, readChart, type ChartSpec } from '../../charts/model'
import { luminance, parseColor } from '../colors'
import { asDory } from './dory'
import { applyColorMap, captureOriginalColors, type ElementColorMap } from './elements'

function makeMark(mark: ChartMark): FabricObject {
  const paint = {
    fill: mark.fill === 'none' ? null : mark.fill,
    stroke: mark.stroke ?? null,
    strokeWidth: mark.strokeWidth ?? 0,
    strokeLineJoin: 'round' as const,
    strokeLineCap: 'round' as const,
    objectCaching: false,
  }
  switch (mark.shape) {
    case 'path':
      return new Path(mark.d, { ...paint, fillRule: mark.evenOdd ? 'evenodd' : 'nonzero' })
    case 'rect':
      return new Rect({ ...paint, left: mark.x + mark.width / 2, top: mark.y + mark.height / 2, width: mark.width, height: mark.height, rx: mark.rx, ry: mark.rx })
    case 'circle':
      return new Circle({ ...paint, left: mark.cx, top: mark.cy, radius: mark.r })
  }
}

function captionText(label: string, left: number, top: number, width: number, fill: string, numeric = false): FabricText {
  const fontSize = numeric ? 9 : 10
  const text = new FabricText(label, {
    left, top, fontFamily: 'Arial', fontSize, fontWeight: 600, objectCaching: false, fill,
  })
  // Fit short names before truncating. The full label stays in the document.
  if (text.width > width) text.set('fontSize', Math.max(8, fontSize * width / text.width))
  if (numeric && text.width > width) text.set('scaleX', width / text.width)
  else if (text.width > width) {
    const chars = Array.from(label)
    let end = Math.floor(chars.length * width / text.width)
    do {
      text.set('text', chars.slice(0, end).join('') + '…')
      end--
    } while (text.width > width && end >= 0)
  }
  return text
}

function drawables(chart: ChartSpec, map?: ElementColorMap): FabricObject[] {
  const style = chart.style ?? DEFAULT_CHART_STYLE
  const values = chart.rows.map((r) => r.value)
  const { marks, captions } = chartPlot(chart.kind, values, chart)
  const labels = style.values ? formattedValues(values, style) : []
  const colored = (part: FabricObject) => {
    if (map) {
      captureOriginalColors(part)
      applyColorMap(part, map)
    }
    return part
  }
  const parts = marks.map((mark) => colored(makeMark(mark)))
  for (const caption of captions) {
    const label = style.labels ? chart.rows[caption.index].label.trim() : ''
    const value = labels[caption.index]
    const background = caption.slice === undefined ? null : parts[caption.slice].fill
    const rgb = typeof background === 'string' ? parseColor(background) : null
    const fill = rgb && luminance(rgb) < 0.2 ? '#ffffff' : INK
    const split = caption.slice !== undefined && label && value ? 5 : 0
    if (label) parts.push(captionText(label, caption.x, caption.y - split, caption.width, fill))
    if (value) parts.push(captionText(value, caption.x, caption.valueY ?? caption.y + split, caption.width, fill, true))
  }

  if (style.legend) {
    // Reserve at most three rows, including an overflow count on dense charts.
    const count = Math.min(chart.rows.length, 9)
    const columns = count <= 4 ? Math.min(2, count) : 3
    const height = Math.ceil(count / columns) * 14 + 4
    const scale = (CHART_SIZE - height) / CHART_SIZE
    for (const part of parts) {
      part.set({ left: part.left * scale + height / 2, top: part.top * scale, scaleX: part.scaleX * scale, scaleY: part.scaleY * scale })
    }
    const cell = (CHART_SIZE - 8) / columns
    for (let i = 0; i < count; i++) {
      const x = 8 + cell * (i % columns)
      const y = CHART_SIZE - height + 9 + Math.floor(i / columns) * 14
      const more = i === count - 1 && chart.rows.length > count
      if (!more) parts.push(colored(makeMark({ shape: 'circle', cx: x, cy: y, r: 3.5, fill: rowColor(chart, i) })))
      const label = more ? `+${chart.rows.length - i}` : chart.rows[i].label.trim() || String(i + 1)
      const text = captionText(label, x + 7, y, cell - 16, INK)
      text.set('originX', 'left')
      parts.push(text)
    }
  }
  return parts
}

/** One selectable layer. The paths and text are derived from the data and never saved as extra layers. */
export class DoryChart extends FabricObject {
  static override type = 'DoryChart'
  declare chart: ChartSpec
  private cached?: { chart: ChartSpec; map?: ElementColorMap; parts: FabricObject[] }

  constructor(options: Record<string, unknown>) {
    super()
    const chart = readChart(options.chart)
    if (!chart) throw new Error('Invalid chart data')
    this.setOptions({ width: CHART_SIZE, height: CHART_SIZE, strokeWidth: 0, fill: null, objectCaching: false, ...options, chart })
  }

  private parts(): FabricObject[] {
    const map = asDory(this).colorMap
    if (!this.cached || this.cached.chart !== this.chart || this.cached.map !== map) {
      this.cached = { chart: this.chart, map, parts: drawables(this.chart, map) }
    }
    return this.cached.parts
  }

  override _render(ctx: CanvasRenderingContext2D): void {
    ctx.save()
    ctx.translate(-this.width / 2, -this.height / 2)
    ctx.scale(this.width / CHART_SIZE, this.height / CHART_SIZE)
    for (const part of this.parts()) part.render(ctx)
    ctx.restore()
  }

  override _toSVG(): string[] {
    const transform = `translate(${-this.width / 2} ${-this.height / 2}) scale(${this.width / CHART_SIZE} ${this.height / CHART_SIZE})`
    return ['<g ', 'COMMON_PARTS', ` transform="${transform}">\n`, ...this.parts().map((part) => part.toSVG()), '</g>\n']
  }

  override toObject<T extends Record<string, unknown>, K extends string = never>(propertiesToInclude: K[] = []): T {
    return super.toObject(['chart', ...propertiesToInclude] as never[]) as unknown as T
  }
}

classRegistry.setClass(DoryChart)
