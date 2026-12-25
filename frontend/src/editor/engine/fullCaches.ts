/**
 * Fabric draws a group, a masked picture and most other objects on a hidden canvas of their own first. It keeps that
 * canvas at 2 megapixels or less and stretches it to fit, which is a fair price while editing but blurs a file: a group
 * as large as the page came out soft at 2x and softer at 4x. While a picture is made the hidden canvases may be as
 * large as they need to be.
 */
import { config, type FabricObject, Group } from 'fabric'

/** iPhones and iPads leave a larger canvas empty. */
const SAFE_PIXELS = 16_777_216
const MAX_SIDE = 16_384

/** The largest hidden canvas for an output of `outputPixels`: room for an object that hangs past the page. */
export function cacheLimit(outputPixels: number): number {
  const wanted = Math.max(config.perfLimitSizeTotal, outputPixels * 2)
  return outputPixels > SAFE_PIXELS ? wanted : Math.min(wanted, SAFE_PIXELS)
}

function dropCache(object: FabricObject): void {
  ;(object as unknown as { _removeCacheCanvas(): void })._removeCacheCanvas()
  if (object instanceof Group) for (const child of object.getObjects()) dropCache(child)
}

/**
 * Runs `draw`, which must paint `objects` before it returns, with hidden canvases large enough for `outputPixels`. Each
 * is given up as soon as its object is on the picture, so that a page full of large ones does not hold them all at once.
 */
export function withFullCaches<T>(objects: readonly FabricObject[], outputPixels: number, draw: () => T): T {
  const { perfLimitSizeTotal, maxCacheSideLimit } = config
  const restore = objects.map((object) => {
    const own = Object.getOwnPropertyDescriptor(object, 'render') // a shape's effect draws through its own
    const render = object.render
    object.render = (ctx) => {
      render.call(object, ctx)
      dropCache(object)
    }
    return () => (own ? Object.defineProperty(object, 'render', own) : Reflect.deleteProperty(object, 'render'))
  })
  config.configure({ perfLimitSizeTotal: cacheLimit(outputPixels), maxCacheSideLimit: MAX_SIDE })
  try {
    return draw()
  } finally {
    config.configure({ perfLimitSizeTotal, maxCacheSideLimit })
    for (const undo of restore) undo()
  }
}
