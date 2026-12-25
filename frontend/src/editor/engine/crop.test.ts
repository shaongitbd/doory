import { ActiveSelection, FabricImage, type FabricObject } from 'fabric'
import { createBlankDocument } from '@/lib/document'
import { createMemoryAdapter } from '../dev/memoryAdapter'
import { installImageStub } from '../test/imageStub'
import { type CropGeometry, clampCrop, cropToFrame, fitAspect, frameToCrop, trimCrop } from './crop'
import { EditorEngine } from './editor'
import { asDory } from './objects/dory'

const base: CropGeometry = { natW: 400, natH: 200, sx: 0.5, sy: 0.5, angle: 0, flipX: false, flipY: false, ghostCenter: { x: 300, y: 200 } }

describe('crop geometry', () => {
  it('a full-image crop maps to a frame the size of the scaled image, centred on the ghost', () => {
    const f = cropToFrame(base, { cropX: 0, cropY: 0, width: 400, height: 200 })
    expect(f).toEqual({ cx: 300, cy: 200, w: 200, h: 100 })
  })

  it('frameToCrop inverts cropToFrame for arbitrary rotation and flips', () => {
    for (const angle of [0, 30, 90, 217]) {
      for (const flipX of [false, true]) {
        for (const flipY of [false, true]) {
          const g = { ...base, angle, flipX, flipY }
          const c = { cropX: 40, cropY: 25, width: 180, height: 90 }
          const back = frameToCrop(g, cropToFrame(g, c))
          expect(back.cropX).toBeCloseTo(c.cropX, 6)
          expect(back.cropY).toBeCloseTo(c.cropY, 6)
          expect(back.width).toBeCloseTo(c.width, 6)
          expect(back.height).toBeCloseTo(c.height, 6)
        }
      }
    }
  })

  it('moving the frame right moves the crop window right (and left when flipped)', () => {
    const c = { cropX: 100, cropY: 50, width: 100, height: 100 }
    const f = cropToFrame(base, c)
    expect(frameToCrop(base, { ...f, cx: f.cx + 20 }).cropX).toBeCloseTo(140)
    const flipped = { ...base, flipX: true }
    const ff = cropToFrame(flipped, c)
    expect(frameToCrop(flipped, { ...ff, cx: ff.cx + 20 }).cropX).toBeCloseTo(60)
  })

  it('moving along a rotated axis uses the image axes', () => {
    const g = { ...base, angle: 90 }
    const c = { cropX: 100, cropY: 50, width: 100, height: 100 }
    const f = cropToFrame(g, c)
    // At 90° the image x axis points down the screen.
    expect(frameToCrop(g, { ...f, cy: f.cy + 10 }).cropX).toBeCloseTo(120)
  })

  it('clamps to the image bounds and size', () => {
    expect(clampCrop(base, { cropX: -50, cropY: 190, width: 100, height: 50 })).toEqual({ cropX: 0, cropY: 150, width: 100, height: 50 })
    expect(clampCrop(base, { cropX: 0, cropY: 0, width: 9999, height: 9999 })).toMatchObject({ width: 400, height: 200 })
    expect(clampCrop(base, { cropX: 0, cropY: 0, width: 0, height: 0 }).width).toBe(8)
  })

  it('trims the parts of a region that lie outside the image', () => {
    expect(trimCrop(base, { cropX: -50, cropY: 150, width: 200, height: 100 })).toEqual({ cropX: 0, cropY: 150, width: 150, height: 50 })
    expect(trimCrop(base, { cropX: 10, cropY: 20, width: 100, height: 50 })).toEqual({ cropX: 10, cropY: 20, width: 100, height: 50 })
  })

  it('fits an aspect ratio inside the image around the current centre', () => {
    const full = { cropX: 0, cropY: 0, width: 400, height: 200 }
    const sq = fitAspect(base, full, 1)
    expect(sq.width / sq.height).toBeCloseTo(1)
    expect(sq.height).toBeCloseTo(200)
    expect(sq.cropX).toBeCloseTo(100)
    const wide = fitAspect(base, { cropX: 100, cropY: 50, width: 100, height: 100 }, 2)
    expect(wide.width / wide.height).toBeCloseTo(2)
    expect(wide.cropX).toBeGreaterThanOrEqual(0)
    expect(wide.cropX + wide.width).toBeLessThanOrEqual(400)
  })

  it('accounts for non-uniform scale when matching the visual aspect', () => {
    const g = { ...base, sx: 1, sy: 0.5 }
    const c = fitAspect(g, { cropX: 0, cropY: 0, width: 400, height: 200 }, 1)
    expect((c.width * g.sx) / (c.height * g.sy)).toBeCloseTo(1)
  })
})

describe('crop session', () => {
  let restore: () => void
  beforeEach(() => {
    restore = installImageStub({ width: 200, height: 100 })
    vi.spyOn(FabricImage.prototype, '_render').mockImplementation(() => undefined)
    URL.createObjectURL = vi.fn(() => 'blob:fake')
  })
  afterEach(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve))
    vi.restoreAllMocks()
    restore()
    document.body.innerHTML = ''
  })

  async function mountImage() {
    const engine = new EditorEngine({ adapter: createMemoryAdapter().adapter, document: createBlankDocument(800, 600), meta: { id: 'd', title: 'T', mode: 'guest' }, ephemeral: true })
    const host = document.createElement('div')
    document.body.appendChild(host)
    const pageId = engine.state.doc.pages[0].id
    engine.mountPage(pageId, host)
    const view = await engine.whenView(pageId)
    view.setLayout(1, { x: 0, y: 0, width: 800, height: 600 })
    await engine.insert.imageFiles([new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' })])
    await vi.waitFor(() => expect(view.canvas.getObjects()).toHaveLength(1))
    const img = view.canvas.getObjects()[0] as FabricImage
    view.selectObjects([img])
    const doubleClick = (): void => void view.canvas.fire('mouse:dblclick', { target: img, scenePoint: img.getCenterPoint() } as never)
    return { engine, view, img, doubleClick }
  }

  async function setup() {
    const { engine, view, img } = await mountImage()
    await engine.crop.start()
    const frame = view.canvas.getActiveObject() as FabricObject
    // Alt held, so snapping stays out of the way.
    const e = new MouseEvent('mousemove', { altKey: true })
    const drag = (patch: { scaleX?: number; scaleY?: number; left?: number }): void => {
      frame.set(patch)
      view.canvas.fire('object:scaling', { target: frame, e } as never)
    }
    const move = (left: number): void => {
      frame.set({ left })
      view.canvas.fire('object:moving', { target: frame, e } as never)
    }
    const release = (): void => void view.canvas.fire('object:modified', { target: frame } as never)
    return { engine, img, frame, drag, move, release }
  }

  it('crops one side without moving the other', async () => {
    const { engine, img, drag, release } = await setup()
    drag({ scaleX: 0.5 })
    release()
    expect(img.width).toBeCloseTo(100)
    for (let i = 1; i <= 10; i++) drag({ scaleY: 1 - i * 0.04 })
    release()
    expect(img.width).toBeCloseTo(100)
    expect(img.height).toBeCloseTo(60)
    engine.dispose()
  })

  it('stops a resize at the edge of the image without moving the other side', async () => {
    const { engine, img, frame, drag, release } = await setup()
    drag({ scaleX: 0.5 })
    release()
    expect(img.cropX).toBeCloseTo(50)
    expect(img.cropX + img.width).toBeCloseTo(150)
    // Fabric's left handle keeps the right edge where it is.
    const right = frame.getCenterPoint().x + frame.width / 2
    drag({ scaleX: 2, left: right - frame.width })
    release()
    expect(img.cropX).toBeCloseTo(0)
    expect(img.cropX + img.width).toBeCloseTo(150)
    engine.dispose()
  })

  it('keeps the size when the frame is moved past the edge of the image', async () => {
    const { engine, img, frame, drag, move, release } = await setup()
    drag({ scaleX: 0.5 })
    release()
    move(frame.left - frame.width)
    release()
    expect(img.cropX).toBeCloseTo(0)
    expect(img.width).toBeCloseTo(100)
    engine.dispose()
  })

  it('starts cropping when the selected picture is double-clicked', async () => {
    const { engine, img, doubleClick } = await mountImage()
    doubleClick()
    await vi.waitFor(() => expect(engine.crop.active).toBe(true))
    expect(engine.state.ui.cropping).toMatchObject({ id: asDory(img).id })
    engine.dispose()
  })

  it('does not crop a picture that is not selected on double-click', async () => {
    const { engine, view, doubleClick } = await mountImage()
    view.canvas.discardActiveObject()
    doubleClick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(engine.state.ui.cropping).toBeNull()
    engine.dispose()
  })

  it('does not crop a locked picture on double-click', async () => {
    const { engine, img, doubleClick } = await mountImage()
    engine.arrange.toggleLock()
    expect(asDory(img).locked).toBe(true)
    doubleClick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(engine.state.ui.cropping).toBeNull()
    engine.dispose()
  })

  it('measures how far the selected picture reaches past the page, so the canvas can show its handles', async () => {
    const { engine, view, img } = await mountImage()
    expect(view.selectionOverhang).toBe(0)
    img.set({ left: img.left - (img.getBoundingRect().left + 150) })
    img.setCoords()
    expect(view.selectionOverhang).toBeCloseTo(150)
    await engine.crop.start()
    expect(view.selectionOverhang).toBeGreaterThanOrEqual(150) // the crop frame (its stroke adds a pixel), while cropping
    engine.crop.cancel()
    view.canvas.discardActiveObject()
    expect(view.selectionOverhang).toBe(0)
    engine.dispose()
  })
  it('moves the picture under a fixed frame when the dimmed part is dragged, without leaving the frame empty', async () => {
    const { engine, img, frame, drag, release } = await setup()
    drag({ scaleX: 0.5 })
    release()
    const ghost = engine.activeView()!.canvas.getObjects().find((o) => o !== img && o !== frame) as FabricImage
    const canvas = engine.activeView()!.canvas
    const at = frame.getCenterPoint()
    const startX = img.cropX
    const pan = (dx: number): void => {
      ghost.set({ left: ghost.left + dx })
      canvas.fire('object:moving', { target: ghost, e: new MouseEvent('mousemove', { altKey: true }) } as never)
    }
    pan(-30)
    expect(img.cropX).toBeCloseTo(startX + 30 / Math.abs(img.scaleX))
    pan(-1000)
    expect(img.cropX).toBeCloseTo(200 - img.width)
    pan(2000)
    expect(img.cropX).toBeCloseTo(0)
    expect(frame.getCenterPoint().x).toBeCloseTo(at.x)
    // Releasing gives the frame its handles back, after a drag, a plain click or a Shift-click on the dimmed part.
    for (const picked of [ghost, new ActiveSelection([frame, ghost], { canvas })]) {
      canvas.setActiveObject(picked)
      canvas.fire('mouse:up', {} as never)
      await vi.waitFor(() => expect(canvas.getActiveObject()).toBe(frame))
    }
    expect(engine.crop.active).toBe(true)
    engine.dispose()
  })

  it('zooms the picture around the frame and keeps its size on the page', async () => {
    const { engine, img } = await setup()
    const scale = img.scaleX
    const shown = img.width * img.scaleX
    expect(engine.crop.setZoom(0.5)).toBeCloseTo(1) // can't go smaller than the frame
    expect(engine.crop.setZoom(2)).toBeCloseTo(2)
    expect(img.scaleX).toBeCloseTo(scale * 2)
    expect(img.width).toBeCloseTo(100)
    expect(img.width * img.scaleX).toBeCloseTo(shown)
    expect(img.cropX).toBeCloseTo(50) // the middle stays in the middle
    engine.crop.cancel()
    expect(img.scaleX).toBeCloseTo(scale)
    expect(img.width).toBeCloseTo(200)
    await engine.crop.start()
    engine.crop.setZoom(2)
    engine.crop.apply()
    expect(img.scaleX).toBeCloseTo(scale * 2)
    engine.dispose()
  })
})
