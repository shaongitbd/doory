import { CHART_SIZE, chartPlot, type ChartMark } from '../charts/geometry'
import { CHART_SAMPLES, type ChartKind } from '../charts/model'
export { CHART_KINDS, CHART_SAMPLES, type ChartKind } from '../charts/model'

function svgMark(mark: ChartMark): string {
  const stroke = mark.stroke ? ` stroke="${mark.stroke}" stroke-width="${mark.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"` : ''
  const paint = `fill="${mark.fill}"${stroke}`
  switch (mark.shape) {
    case 'rect':
      return `<rect x="${mark.x}" y="${mark.y}" width="${mark.width}" height="${mark.height}" rx="${mark.rx}" ${paint}/>`
    case 'circle':
      return `<circle cx="${mark.cx}" cy="${mark.cy}" r="${mark.r}" ${paint}/>`
    case 'path':
      return `<path d="${mark.d}"${mark.evenOdd ? ' fill-rule="evenodd"' : ''} ${paint}/>`
  }
}

/** Small, label-free previews for the Shapes drawer. */
export function chartSvg(kind: ChartKind, values: readonly number[] = CHART_SAMPLES[kind]): string {
  const safe = values.filter((v) => Number.isFinite(v))
  const data = safe.length > 0 ? safe : CHART_SAMPLES[kind]
  const body = chartPlot(kind, data).marks.map(svgMark).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CHART_SIZE} ${CHART_SIZE}" width="${CHART_SIZE}" height="${CHART_SIZE}">${body}</svg>`
}
