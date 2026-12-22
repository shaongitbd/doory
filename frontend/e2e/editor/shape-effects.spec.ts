import { readFile } from 'node:fs/promises'
import { expect, type Page, test } from '@playwright/test'
import { addShape, addText, click, getDoc, openDownloadDialog, openEditor, pageObjects, toClient, toolbarOf, waitForObjectCount } from './helpers'

const section = (page: Page) => page.getByTestId('more-effects')

async function openEffects(page: Page): Promise<void> {
  await toolbarOf(page).getByTestId('ed-shape-more').click()
  await section(page).getByRole('button', { name: 'Effects', exact: true }).click()
}

/** A point just outside the figure, expressed in page coordinates. */
async function shapeEdge(page: Page): Promise<[number, number]> {
  const [shape] = await pageObjects(page)
  return [Math.round(Number(shape.left) + Number(shape.width) / 4), Math.round(Number(shape.top) - Number(shape.height) / 2 - 16)]
}

async function livePixel(page: Page, [x, y]: [number, number]): Promise<number[]> {
  const client = await toClient(page, x, y)
  return page.locator('[data-artboard] canvas.lower-canvas').evaluate((canvas: HTMLCanvasElement, point) => {
    const rect = canvas.getBoundingClientRect()
    const px = Math.round((point.x - rect.x) * canvas.width / rect.width)
    const py = Math.round((point.y - rect.y) * canvas.height / rect.height)
    return [...canvas.getContext('2d')!.getImageData(px, py, 1, 1).data]
  }, client)
}

async function download(page: Page, format: RegExp): Promise<Buffer> {
  await openDownloadDialog(page)
  const dialog = page.getByRole('dialog', { name: 'Download' })
  await dialog.getByRole('radio', { name: format }).check()
  if (format.source === '^PNG') await dialog.getByRole('button', { name: '1x', exact: true }).click()
  const pending = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download', exact: true }).click()
  await expect(dialog).toBeHidden()
  return readFile(await (await pending).path())
}

async function exportPixel(page: Page, file: Buffer, type: string, [x, y]: [number, number]): Promise<number[]> {
  return page.evaluate(async ({ data, type, x, y }) => {
    const image = new Image()
    image.src = `data:${type};base64,${data}`
    await image.decode()
    const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return [...ctx.getImageData(x, y, 1, 1).data]
  }, { data: file.toString('base64'), type, x, y })
}

const violet = (rgba: number[]) => rgba[2] - rgba[1]

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 820, height: 1180 },
  { width: 390, height: 844 },
]) {
  test(`shape blur and glow render and fit at ${viewport.width} × ${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await openEditor(page, 'doc=blank&w=560&h=560&theme=light')
    await addShape(page, 'rect')
    const edge = await shapeEdge(page)
    expect(violet(await livePixel(page, edge))).toBeLessThan(3)
    await openEffects(page)
    const slider = section(page).getByRole('slider', { name: 'Shape blur' })
    await expect(slider).toHaveValue('0')
    await slider.fill('15')
    await slider.press('ArrowRight')
    await expect(slider).toHaveValue('16')

    await expect.poll(async () => violet(await livePixel(page, edge))).toBeGreaterThan(4)
    const blurred = violet(await livePixel(page, edge))
    await section(page).getByRole('switch', { name: 'Outer glow' }).click()
    await section(page).getByRole('slider', { name: 'Intensity' }).fill('25')
    await expect.poll(async () => violet(await livePixel(page, edge))).toBeGreaterThan(blurred)
    await expect.poll(async () => (await pageObjects(page))[0].effects).toMatchObject({ shapeBlur: 16, glow: { blur: 25 } })

    const scroll = await slider.evaluate((input) => {
      const rect = input.getBoundingClientRect()
      return { left: rect.left, right: rect.right, available: window.innerWidth }
    })
    expect(scroll.left).toBeGreaterThanOrEqual(0)
    expect(scroll.right).toBeLessThanOrEqual(scroll.available + 1)

    await section(page).getByRole('switch', { name: 'Shadow', exact: true }).click()
    await expect(section(page).getByRole('switch', { name: 'Outer glow' })).not.toBeChecked()
    await expect.poll(async () => (await pageObjects(page))[0].effects).toEqual({ shapeBlur: 16, shadow: expect.anything() })
  })
}

test('shape blur preserves a native shadow from an older design', async ({ page }) => {
  await openEditor(page, 'doc=blank&w=560&h=560&theme=light')
  await addShape(page, 'rect')
  const doc = await getDoc(page)
  const [shape] = doc.pages[0].objects
  const nativeShadow = { color: '#000000', blur: 20, offsetX: 16, offsetY: 16 }
  shape.shadow = { ...nativeShadow, type: 'shadow' }
  await page.evaluate((saved) => localStorage.setItem('doory.harness.doc', JSON.stringify(saved)), doc)
  await openEditor(page, 'doc=stored&theme=light')
  await click(page, Number(shape.left), Number(shape.top))
  await openEffects(page)
  const blur = section(page).getByRole('slider', { name: 'Shape blur' })
  await blur.fill('16')
  await expect.poll(async () => (await pageObjects(page))[0]).toMatchObject({ effects: { shapeBlur: 16 }, shadow: nativeShadow })
  await page.evaluate((saved) => localStorage.setItem('doory.harness.doc', JSON.stringify(saved)), await getDoc(page))
  await openEditor(page, 'doc=stored&theme=light')
  await click(page, Number(shape.left), Number(shape.top))
  await openEffects(page)
  await expect(section(page).getByRole('slider', { name: 'Shape blur' })).toHaveValue('16')
  await section(page).getByRole('slider', { name: 'Shape blur' }).press('Home')
  await expect.poll(async () => (await pageObjects(page))[0]).toMatchObject({ shadow: nativeShadow })
  expect((await pageObjects(page))[0].effects).toBeUndefined()
})

test('shape effects keep their painted edges when duplicated and grouped', async ({ page }) => {
  await openEditor(page, 'doc=blank&w=560&h=560&theme=light')
  await addShape(page, 'rect')
  const edge = await shapeEdge(page)
  await openEffects(page)
  await section(page).getByRole('slider', { name: 'Shape blur' }).fill('18')
  await section(page).getByRole('switch', { name: 'Outer glow' }).click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+d')
  await waitForObjectCount(page, 2)
  const effects = { shapeBlur: 18, glow: expect.anything() }
  expect((await pageObjects(page)).map((object) => object.effects)).toEqual([effects, effects])
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')
  await expect.poll(async () => (await pageObjects(page))[0].type).toBe('group')
  await expect.poll(async () => violet(await livePixel(page, edge))).toBeGreaterThan(4)
  const png = await download(page, /^PNG/)
  expect(violet(await exportPixel(page, png, 'image/png', edge))).toBeGreaterThan(4)
})

test('shape effects undo, redo, survive reload and render in downloads', async ({ page }) => {
  await openEditor(page, 'doc=blank&w=560&h=560&theme=light')
  await addShape(page, 'rect')
  const edge = await shapeEdge(page)
  await openEffects(page)
  await section(page).getByRole('slider', { name: 'Shape blur' }).fill('18')
  await section(page).getByRole('switch', { name: 'Outer glow' }).click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await pageObjects(page))[0].effects).toEqual({ shapeBlur: 18 })
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await pageObjects(page))[0].effects).toBeUndefined()
  await expect.poll(async () => violet(await livePixel(page, edge))).toBeLessThan(3)
  await page.keyboard.press('Control+Shift+z')
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(async () => (await pageObjects(page))[0].effects).toMatchObject({ shapeBlur: 18, glow: expect.anything() })

  await page.evaluate((doc) => localStorage.setItem('doory.harness.doc', JSON.stringify(doc)), await getDoc(page))
  await openEditor(page, 'doc=stored&theme=light')
  await expect.poll(async () => violet(await livePixel(page, edge))).toBeGreaterThan(4)

  const png = await download(page, /^PNG/)
  expect(violet(await exportPixel(page, png, 'image/png', edge))).toBeGreaterThan(4)
  const svg = await download(page, /^SVG/)
  expect(svg.toString()).toContain('<feGaussianBlur stdDeviation="18"')
  expect(svg.toString()).toContain('<feDropShadow in="shape"')
  expect(svg.toString()).toContain('<rect')
  expect(violet(await exportPixel(page, svg, 'image/svg+xml', edge))).toBeGreaterThan(4)
  const pdf = await download(page, /^PDF/)
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')

  await addText(page)
  await page.keyboard.press('Escape')
  await toolbarOf(page).getByTestId('ed-overflow').click()
  await section(page).getByRole('button', { name: 'Effects', exact: true }).click()
  await expect(page.getByRole('switch', { name: 'Glow', exact: true })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Shape blur' })).toHaveCount(0)
})
