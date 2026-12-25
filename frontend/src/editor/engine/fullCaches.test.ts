import { config, FabricObject, Group, Rect } from 'fabric'
import type { DocObject, DocPage } from '@/types/document'
import { cacheLimit, withFullCaches } from './fullCaches'
import { renderPageToCanvas } from './render'
import type { LoadContext } from './serialization'

const ctx = { resolveSrc: async (src: string) => src, ensureFonts: async () => undefined } as unknown as LoadContext

/** Fine stripes over the whole page, loose or as one group. */
function page(grouped: boolean): DocPage {
  const bar = (i: number, dx: number, dy: number): DocObject => ({ id: `s${i}`, type: 'rect', originX: 'left', originY: 'top', left: 20 + i * 20 - dx, top: 20 - dy, width: 1, height: 600, fill: '#000000', strokeWidth: 0, scaleX: 1, scaleY: 1 })
  const count = 48
  const objects = grouped
    ? [{ id: 'g', type: 'group', originX: 'left', originY: 'top', left: 20, top: 20, width: 941, height: 600, scaleX: 1, scaleY: 1, objects: Array.from({ length: count }, (_, i) => bar(i, 20 + 941 / 2, 20 + 300)) } as unknown as DocObject]
    : Array.from({ length: count }, (_, i) => bar(i, 0, 0))
  return { id: 'p', background: { type: 'solid', color: '#ffffff' }, objects }
}

/** The darkest pixel of a row: black for a sharp stripe, grey for one that was stretched. */
async function darkest(grouped: boolean, multiplier: number): Promise<number> {
  const canvas = await renderPageToCanvas(page(grouped), { width: 1000, height: 653 }, ctx, { multiplier })
  const row = canvas.getContext('2d')!.getImageData(0, Math.round(300 * multiplier), canvas.width, 1).data
  let min = 255
  let sum = 0
  for (let i = 0; i < row.length; i += 4) {
    min = Math.min(min, row[i])
    if (row[i] > 8 && row[i] < 247) sum++
  }
  return min + sum
}

describe('hidden canvases of a picture', () => {
  it.each([2, 4])('a group as large as the page is as sharp as its parts at %ix', async (multiplier) => {
    expect(await darkest(false, multiplier)).toBe(0)
    expect(await darkest(true, multiplier)).toBe(0)
  }, 20_000)

  it('stays within what phones can draw, unless the picture itself is larger', () => {
    expect(cacheLimit(100)).toBe(config.perfLimitSizeTotal)
    expect(cacheLimit(4_000_000)).toBe(8_000_000)
    expect(cacheLimit(12_000_000)).toBe(16_777_216)
    expect(cacheLimit(20_000_000)).toBe(40_000_000)
  })

  it('gives each hidden canvas up after its object, keeps an own render, and puts everything back, also after an error', () => {
    const before = [config.perfLimitSizeTotal, config.maxCacheSideLimit]
    const child = new Rect({ width: 10, height: 10 })
    const group = new Group([child])
    const plain = new Rect({ width: 10, height: 10 })
    const own = vi.fn()
    plain.render = own
    const drop = vi.spyOn(FabricObject.prototype as unknown as { _removeCacheCanvas(): void }, '_removeCacheCanvas')
    const context = document.createElement('canvas').getContext('2d')!
    expect(() =>
      withFullCaches([group, plain], 5_000_000, () => {
        expect(config.perfLimitSizeTotal).toBe(10_000_000)
        group.render(context)
        plain.render(context)
        throw new Error('no memory')
      }),
    ).toThrow('no memory')
    expect(drop.mock.contexts).toEqual(expect.arrayContaining([group, child, plain]))
    expect(own).toHaveBeenCalledOnce()
    expect(plain.render).toBe(own)
    expect(Object.hasOwn(group, 'render')).toBe(false)
    expect([config.perfLimitSizeTotal, config.maxCacheSideLimit]).toEqual(before)
    drop.mockRestore()
  })
})
