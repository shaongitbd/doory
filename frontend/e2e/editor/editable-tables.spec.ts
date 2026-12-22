import { readFile } from 'node:fs/promises'
import { type Page, expect, test } from '@playwright/test'
import { drag, getDoc, openDownloadDialog, openEditor, openTool, pageObjects, toClient, toolbarOf, waitForObjectCount } from './helpers'

interface Table {
  type: string
  left: number
  top: number
  width: number
  height: number
  table: { rows: { size: number }[]; columns: { size: number }[]; borderColor: string; borderWidth: number }
}

async function table(page: Page): Promise<Table> {
  return (await pageObjects(page))[0] as unknown as Table
}

function values(obj: Table) {
  return Object.entries(obj).filter(([key]) => key.startsWith('cell_')).map(([, value]) => value as { text: string; fill: string; align: string; bold: boolean })
}

async function insert(page: Page) {
  await openEditor(page, 'doc=blank&w=800&h=600')
  await openTool(page, 'shapes')
  await page.locator('summary').filter({ hasText: /^Table$/ }).click()
  await page.getByTestId('table-size-3-2').click()
  await waitForObjectCount(page, 1)
  const obj = await table(page)
  expect(obj.type).toBe('dorytable')
  expect(obj.table.rows).toHaveLength(3)
  expect(obj.table.columns).toHaveLength(2)
  return obj
}

function first(obj: Table) {
  return { x: obj.left - obj.width / 2 + obj.table.columns[0].size / 2, y: obj.top - obj.height / 2 + obj.table.rows[0].size / 2 }
}

async function edit(page: Page, obj: Table) {
  const point = first(obj)
  const { x, y } = await toClient(page, point.x, point.y)
  await page.mouse.dblclick(x, y)
  const input = page.getByTestId('table-cell-input')
  await expect(input).toBeFocused()
  return input
}

async function action(page: Page, id: string) {
  await toolbarOf(page).getByTestId('table-structure').click()
  await page.getByTestId(`table-${id}`).click()
}

async function download(page: Page, format: string) {
  await openDownloadDialog(page)
  const dialog = page.getByRole('dialog', { name: 'Download' })
  await dialog.getByRole('radio', { name: new RegExp(`^${format}`) }).check()
  const pending = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download', exact: true }).click()
  return readFile(await (await pending).path())
}

test('menu cells survive insertion, deletion, undo, duplicate and reopening', async ({ page }) => {
  const obj = await insert(page)
  const input = await edit(page, obj)
  await input.fill('Breakfast')
  await input.press('Tab')
  await input.fill('AED 35')
  await input.press('Shift+Tab')
  await expect(input).toHaveValue('Breakfast')
  await input.press('Escape')
  await action(page, 'rows-after')
  await action(page, 'columns-before')
  expect((await table(page)).table.columns).toHaveLength(3)
  await action(page, 'columns-remove')
  await action(page, 'rows-remove')
  expect(values(await table(page)).map((c) => c.text).sort()).toEqual(['AED 35', 'Breakfast'])
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await table(page)).table.rows.length).toBe(4)
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(async () => (await table(page)).table.rows.length).toBe(3)
  await page.keyboard.press('Control+d')
  await waitForObjectCount(page, 2)
  expect(values((await pageObjects(page))[1] as unknown as Table)).toEqual(values(await table(page)))
  await page.keyboard.press('Control+z')
  await waitForObjectCount(page, 1)
  await page.evaluate(() => window.__doory!.saveNow())
  const saved = await getDoc(page)
  await page.evaluate((doc) => localStorage.setItem('doory.harness.doc', JSON.stringify(doc)), saved)
  await openEditor(page, 'doc=stored')
  const restored = await edit(page, await table(page))
  await expect(restored).toHaveValue('Breakfast')
  await restored.fill('Brunch')
  await restored.press('Escape')
  expect(values(await table(page)).map((c) => c.text)).toContain('Brunch')
})

test('custom size, context menu and layer locking respect the selected cell', async ({ page }) => {
  await openEditor(page, 'doc=blank&w=800&h=600')
  await openTool(page, 'shapes')
  await page.locator('summary').filter({ hasText: /^Table$/ }).click()
  await page.getByRole('spinbutton', { name: 'Rows' }).fill('6')
  await page.getByRole('spinbutton', { name: 'Columns' }).fill('3')
  await page.getByRole('button', { name: 'Add table', exact: true }).click()
  await waitForObjectCount(page, 1)
  const obj = await table(page)
  expect(obj.table.rows).toHaveLength(6)
  const point = first(obj)
  const pos = await toClient(page, point.x, point.y)
  await page.mouse.click(pos.x, pos.y, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Insert row below' }).click()
  expect((await table(page)).table.rows).toHaveLength(7)
  await toolbarOf(page).getByRole('button', { name: 'Edit cell', exact: true }).click()
  const input = page.getByTestId('table-cell-input')
  await expect(input).toHaveAccessibleName('Cell 2, 1')
  await input.fill('Delivery')
  await input.press('Escape')
  await openTool(page, 'layers')
  const layer = page.getByRole('treeitem')
  await expect(layer).toHaveCount(1)
  await expect(layer).toContainText('Table')
  await layer.hover()
  await layer.getByRole('button', { name: 'Lock layer' }).click()
  await expect.poll(async () => (await pageObjects(page))[0].locked).toBe(true)
  const locked = await toClient(page, obj.left, point.y)
  await page.mouse.dblclick(locked.x, locked.y)
  await expect(input).toHaveCount(0)
  await expect(toolbarOf(page).getByTestId('table-structure')).toHaveCount(0)
})

test('drag dividers independently, then move and resize a schedule as one layer', async ({ page }) => {
  const obj = await insert(page)
  const { x, y } = first(obj)
  await drag(page, { x: obj.left, y }, { x: obj.left + 35, y })
  const wider = await table(page)
  expect(wider.table.columns[0].size).toBeGreaterThan(obj.table.columns[0].size + 28)
  expect(wider.table.columns[1]).toEqual(obj.table.columns[1])
  const edge = y + obj.table.rows[0].size / 2
  await drag(page, { x, y: edge }, { x, y: edge + 22 })
  const taller = await table(page)
  expect(taller.table.rows[0].size).toBeGreaterThan(obj.table.rows[0].size + 16)
  await drag(page, { x, y }, { x: x + 30, y: y + 45 })
  const moved = await table(page)
  expect(moved.top).toBeGreaterThan(taller.top + 30)
  const corner = { x: moved.left + moved.width / 2, y: moved.top + moved.height / 2 }
  await drag(page, corner, { x: corner.x - 90, y: corner.y - 25 })
  expect((await table(page)).width).toBeLessThan(moved.width - 40)
  await waitForObjectCount(page, 1)
})

test('styled price list renders into PNG, JPG, SVG and PDF', async ({ page }) => {
  const obj = await insert(page)
  const input = await edit(page, obj)
  await input.fill('Coffee & Tea')
  await input.press('Escape')
  const toolbar = toolbarOf(page)
  await toolbar.getByTestId('table-type').click()
  await page.getByRole('combobox', { name: 'Font', exact: true }).selectOption('Nunito')
  await page.getByLabel('Font size', { exact: true }).fill('24')
  await page.getByLabel('Font size', { exact: true }).press('Enter')
  await page.keyboard.press('Escape')
  await toolbar.getByRole('button', { name: 'Align center', exact: true }).click()
  await toolbar.getByRole('button', { name: 'Bold', exact: true }).click()
  for (const [name, color] of [['Cell fill', '#86efac'], ['Table borders', '#1d4ed8']]) {
    await toolbar.getByRole('button', { name, exact: true }).click()
    const hex = page.getByLabel('Hex color', { exact: true })
    await hex.fill(color)
    await hex.press('Enter')
    await page.keyboard.press('Escape')
  }
  const styled = await table(page)
  expect(values(styled)[0]).toMatchObject({ align: 'center', bold: true, fill: '#86efac', fontSize: 24, fontFamily: 'Nunito' })
  expect(styled.table.borderColor).toBe('#1d4ed8')
  for (const format of ['PNG', 'JPG']) {
    const bytes = await download(page, format)
    const samples = await page.evaluate(async ({ data, format, point }) => {
      const image = new Image()
      image.src = `data:image/${format === 'PNG' ? 'png' : 'jpeg'};base64,${data}`
      await image.decode()
      const canvas = new OffscreenCanvas(800, 600)
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0, 800, 600)
      const pixel = (x: number) => Array.from(ctx.getImageData(x, point.y, 1, 1).data.slice(0, 3))
      const center = ctx.getImageData(point.x - 80, point.y - 12, 160, 24).data
      return { fill: pixel(point.x - 135), adjacent: pixel(point.x + 320), text: center.some((v, i) => i % 4 === 1 && v < 120) }
    }, { data: bytes.toString('base64'), format, point: first(obj) })
    samples.fill.forEach((v, i) => expect(Math.abs(v - [134, 239, 172][i])).toBeLessThan(7))
    expect(samples.adjacent).toEqual([255, 255, 255])
    expect(samples.text).toBe(true)
  }
  const svg = (await download(page, 'SVG')).toString()
  expect(svg).toContain('Coffee &amp; Tea')
  expect(svg).toContain('#86efac')
  expect(svg).toContain('#1d4ed8')
  expect(svg).not.toContain('table-cell-input')
  const pdf = await download(page, 'PDF')
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
  expect(pdf.toString('latin1')).toContain('/Subtype /Image')
})

for (const [width, height] of [[1920, 1080], [1440, 900], [1366, 768], [768, 1024], [390, 844], [320, 568]]) {
  test(`insert and edit at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const obj = await insert(page)
    const input = await edit(page, obj)
    await input.fill('Monday')
    await input.press('Escape')
    expect(values(await table(page))[0].text).toBe('Monday')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}
