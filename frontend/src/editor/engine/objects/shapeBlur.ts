import { Color, type FabricObject, Group, Point, util } from 'fabric'
import { canFilter, context2d, createCanvas, drawBlurred, MAX_BLUR_PX } from '../../animation/canvasFx'
import { asDory } from './dory'
import { kindOfLive } from './kinds'

export const MAX_SHAPE_BLUR = 60
const BLUR_PADDING = 4
const MAX_TILE_SIDE = 4096
const MAX_TILE_PIXELS = 4_000_000

export function shapeBlurRadius(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(MAX_SHAPE_BLUR, Math.max(0, value)) : 0
}

const installed = new WeakSet<FabricObject>()
const overflowTracked = new WeakSet<FabricObject>()
let scratch: HTMLCanvasElement | undefined
let nextFilterId = 0

/** Soften one bitmap of the fill and stroke before Fabric applies the object's shadow and opacity. */
function drawShapeBlur(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  zoom: number,
): void {
  const pad = BLUR_PADDING * radius
  const width = w + pad * 2
  const height = h + pad * 2
  const sample = Math.min(zoom, MAX_BLUR_PX / radius, MAX_TILE_SIDE / width, MAX_TILE_SIDE / height, Math.sqrt(MAX_TILE_PIXELS / (width * height)))
  const sw = Math.ceil(width * sample)
  const sh = Math.ceil(height * sample)
  // Keep the filter on a bounded, padded layer. Zoom and shape transforms are applied when compositing it.
  if (canFilter()) {
    if (!scratch || scratch.width < sw || scratch.height < sh) scratch = createCanvas(sw, sh)
    const tile = context2d(scratch)
    tile.clearRect(0, 0, scratch.width, scratch.height)
    tile.filter = `blur(${radius * sample}px)`
    tile.drawImage(source, pad * sample, pad * sample, w * sample, h * sample)
    tile.filter = 'none'
    ctx.drawImage(scratch, 0, 0, sw, sh, x - pad, y - pad, sw / sample, sh / sample)
    return
  }

  // The fallback downsamples a padded source so it can also soften pixels outside the shape.
  const padded = createCanvas(sw, sh)
  context2d(padded).drawImage(source, pad * sample, pad * sample, w * sample, h * sample)
  const output = createCanvas(sw, sh)
  drawBlurred(context2d(output), padded, 0, 0, sw, sh, radius * sample)
  ctx.drawImage(output, x - pad, y - pad, sw / sample, sh / sample)
}

function localPadding(obj: FabricObject, blur: number): number {
  const shadow = obj.shadow
  const shadowPad = shadow ? 2 * Math.max(0, shadow.blur) + Math.max(Math.abs(shadow.offsetX), Math.abs(shadow.offsetY)) : 0
  return BLUR_PADDING * blur + shadowPad
}

/** Extra page pixels the new shape effects can cover, including effects on a group's children. */
export function shapeEffectPadding(obj: FabricObject): number {
  if (obj instanceof Group) return obj.getObjects().reduce((pad, child) => Math.max(pad, shapeEffectPadding(child)), 0)
  if (!installed.has(obj)) return 0
  const effects = asDory(obj).effects
  const blur = shapeBlurRadius(effects?.shapeBlur)
  if (!blur && !effects?.glow) return 0
  const [a, b, c, d] = obj.calcTransformMatrix()
  return Math.ceil(localPadding(obj, blur) * Math.max(Math.hypot(a, c), Math.hypot(b, d)))
}

function includeEffectOverflow(obj: FabricObject): void {
  if (overflowTracked.has(obj)) return
  overflowTracked.add(obj)
  const isOnScreen = obj.isOnScreen.bind(obj)
  obj.isOnScreen = () => {
    if (isOnScreen()) return true
    const view = obj.canvas?.vptCoords
    const pad = shapeEffectPadding(obj)
    if (!view || !pad) return false
    const { left, top, width, height } = obj.getBoundingRect()
    return left - pad <= view.br.x && left + width + pad >= view.tl.x
      && top - pad <= view.br.y && top + height + pad >= view.tl.y
  }
}

/** Match the canvas order: soften the fill and stroke, then cast a shadow (or glow) from that result. */
function svgFilter(obj: FabricObject, id: string, blur: number): string {
  const shadow = obj.shadow
  const stroke = Math.max(0, obj.strokeWidth) * Math.max(1, obj.strokeMiterLimit)
  const pad = localPadding(obj, blur) + stroke
  const halfWidth = Math.max(0, obj.width) / 2 + pad
  const halfHeight = Math.max(0, obj.height) / 2 + pad
  const region = `x="${-halfWidth}" y="${-halfHeight}" width="${2 * halfWidth}" height="${2 * halfHeight}"`
  const filter = [
    `<filter id="${id}" filterUnits="userSpaceOnUse" ${region} color-interpolation-filters="sRGB">`,
    `<feGaussianBlur stdDeviation="${blur}" result="shape"/>`,
  ]
  if (shadow) {
    const offset = util.rotateVector(new Point(shadow.offsetX, shadow.offsetY), util.degreesToRadians(-obj.angle))
    const x = offset.x * (obj.flipX ? -1 : 1)
    const y = offset.y * (obj.flipY ? -1 : 1)
    const color = new Color(shadow.color)
    filter.push(`<feDropShadow in="shape" dx="${x}" dy="${y}" stdDeviation="${Math.max(0, shadow.blur / 2)}" flood-color="${color.toRgb()}" flood-opacity="${color.getAlpha()}"/>`)
  }
  return filter.join('') + '</filter>'
}

export function installShapeEffectRendering(obj: FabricObject): void {
  const effects = asDory(obj).effects
  if ((!shapeBlurRadius(effects?.shapeBlur) && !effects?.glow) || installed.has(obj) || kindOfLive(obj) !== 'shape') return
  installed.add(obj)
  includeEffectOverflow(obj)
  for (let parent = obj.group; parent; parent = parent.group) includeEffectOverflow(parent)
  const blur = (): number => shapeBlurRadius(asDory(obj).effects?.shapeBlur)
  const needsCache = obj.needsItsOwnCache.bind(obj)
  const hasShadow = obj.willDrawShadow.bind(obj)
  const drawCache = obj.drawCacheOnCanvas
  const svgStyles = obj.getSvgStyles.bind(obj)
  const toSVG = obj.toSVG.bind(obj)
  obj.needsItsOwnCache = () => blur() > 0 || needsCache()
  // Fabric's group cache would cut off effects that paint beyond the children's geometric bounds.
  obj.willDrawShadow = () => blur() > 0 || !!asDory(obj).effects?.glow || hasShadow()
  obj.drawCacheOnCanvas = function (ctx) {
    const radius = blur()
    if (!radius) return drawCache.call(this, ctx)
    const { _cacheCanvas: cache, cacheTranslationX, cacheTranslationY, zoomX, zoomY } = this
    drawShapeBlur(ctx, cache, -cacheTranslationX / zoomX, -cacheTranslationY / zoomY, cache.width / zoomX, cache.height / zoomY, radius, Math.max(zoomX, zoomY))
  }
  obj.getSvgStyles = (skipShadow) => svgStyles(skipShadow || blur() > 0)
  obj.toSVG = (reviver) => {
    const radius = blur()
    if (!radius) return toSVG(reviver)
    const id = `doory-shape-blur-${++nextFilterId}`
    const markup = [svgFilter(obj, id, radius), `<g filter="url(#${id})">`, ...obj._toSVG(reviver), '</g>']
    return obj._createBaseSVGMarkup(markup, { reviver })
  }
}

/** Restore the render hooks on clones and on new Fabric instances created by shape controls. */
export function restoreShapeEffectRendering(obj: FabricObject): void {
  installShapeEffectRendering(obj)
  if (obj instanceof Group) {
    obj.getObjects().forEach(restoreShapeEffectRendering)
    if (shapeEffectPadding(obj)) includeEffectOverflow(obj)
  }
}
