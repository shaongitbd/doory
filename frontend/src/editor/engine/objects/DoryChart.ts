import { Circle, classRegistry, FabricObject, FabricText, Path, Rect } from 'fabric'
import { CHART_SIZE, INK, chartPlot, type ChartMark } from '../../charts/geometry'
import { readChart, type ChartSpec } from '../../charts/model'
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

function drawables(chart: ChartSpec, map?: ElementColorMap): FabricObject[] {
  const { marks, captions } = chartPlot(chart.kind, chart.rows.map((r) => r.value))
  const parts = marks.map((mark) => {
    const part = makeMark(mark)
    if (map) {
      captureOriginalColors(part)
      applyColorMap(part, map)
    }
    return part
  })
  for (const caption of captions) {
    const label = chart.rows[caption.index].label.trim()
    if (!label) continue
    const background = caption.slice === undefined ? null : parts[caption.slice].fill
    const rgb = typeof background === 'string' ? parseColor(background) : null
    const fill = rgb && luminance(rgb) < 0.2 ? '#ffffff' : INK
    const text = new FabricText(label, {
      left: caption.x, top: caption.y, fontFamily: 'Arial', fontSize: 10, fontWeight: 600, objectCaching: false, fill,
    })
    // Fit short names before truncating. The full label stays in the document.
    if (text.width > caption.width) text.set('fontSize', Math.max(8, text.fontSize * caption.width / text.width))
    if (text.width > caption.width) {
      const chars = Array.from(label)
      let end = Math.floor(chars.length * caption.width / text.width)
      do {
        text.set('text', chars.slice(0, end).join('') + '…')
        end--
      } while (text.width > caption.width && end >= 0)
    }
    parts.push(text)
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
