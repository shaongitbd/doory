import { expect, test, type Page } from '@playwright/test'
import { click, openEditor, openTool, pageObjects, toolbarOf, waitForObjectCount } from './helpers'

type Chart = { kind: string; rows: { id: string; label: string; value: number }[] }

const data = async (page: Page) => (await pageObjects(page))[0].chart as Chart
const edit = (page: Page) => toolbarOf(page).getByTestId('ed-chart-data')
const panel = (page: Page) => page.getByTestId('ed-chart-data-pop')
const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true })

async function insert(page: Page, kind: string) {
  await openTool(page, 'shapes')
  await page.getByTestId(`chart-${kind}`).click()
  await waitForObjectCount(page, 1)
  await edit(page).click()
  await expect(panel(page)).toBeVisible()
}

// Sample a point in the actual canvas, in the chart's 200 × 200 local coordinates.
async function pixel(page: Page, x: number, y: number) {
  return page.locator('[data-artboard] canvas.lower-canvas').first().evaluate((el, point) => {
    const canvas = el as HTMLCanvasElement
    const doc = window.__doory!.getDocument()
    const obj = doc.pages[0].objects[0]
    const px = Number(obj.left) + (point.x / 200 - 0.5) * Number(obj.width)
    const py = Number(obj.top) + (point.y / 200 - 0.5) * Number(obj.height)
    // On small screens the canvas covers a window of the page, including margins.
    const board = canvas.closest('[data-artboard]')!.getBoundingClientRect()
    const box = canvas.getBoundingClientRect()
    const cx = (board.left + px * board.width / doc.width - box.left) * canvas.width / box.width
    const cy = (board.top + py * board.height / doc.height - box.top) * canvas.height / box.height
    return [...canvas.getContext('2d')!.getImageData(Math.floor(cx), Math.floor(cy), 1, 1).data].slice(0, 3)
  }, { x, y })
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 820, height: 1180 }, { width: 390, height: 844 }]) {
  test.describe(`[layout] charts at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport, hasTouch: viewport.width < 1000, isMobile: viewport.width < 1000 })
    test('edits live, switches types in place and reopens saved data', async ({ page }, testInfo) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await openEditor(page, 'doc=blank')
      await insert(page, 'bar')
      const [initial] = await pageObjects(page)
      expect(initial.type).toBe('dorychart')
      await expect(toolbarOf(page).getByTestId('ed-recolor')).toBeVisible()
      const dialog = page.getByRole('dialog', { name: 'Edit data' })
      await expect(dialog).toBeInViewport({ ratio: 0.99 })
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await panel(page).getByRole('button', { name: 'Remove row 4' }).click()
      for (const [i, label] of ['January', 'February', 'March'].entries()) {
        await field(page, `Label ${i + 1}`).fill(label)
        await field(page, `Value ${i + 1}`).fill(String([20, 35, 45][i]))
      }
      await expect.poll(() => pixel(page, 48, 111)).toEqual([122, 100, 224])
      await field(page, 'Value 3').fill('60')
      await expect.poll(() => pixel(page, 48, 111)).toEqual([255, 255, 255])
      await expect.poll(() => pixel(page, 48, 140)).toEqual([122, 100, 224])
      await expect.poll(() => pixel(page, 160, 45)).toEqual([43, 28, 23])
      await panel(page).getByRole('button', { name: 'Add row' }).click()
      await expect(field(page, 'Label 4')).toBeFocused()
      await field(page, 'Value 4').fill('4.5')
      expect((await data(page)).rows[3].value).toBe(4.5)
      await panel(page).getByRole('button', { name: 'Remove row 4' }).click()
      const { rows } = await data(page)
      expect(rows.map(({ label, value }) => [label, value])).toEqual([['January', 20], ['February', 35], ['March', 60]])
      for (const type of ['Line', 'Pie', 'Donut']) {
        await panel(page).getByRole('button', { name: `${type} chart` }).click()
        expect(await data(page)).toEqual({ kind: type.toLowerCase(), rows })
        const [chart] = await pageObjects(page)
        for (const key of ['id', 'width', 'height', 'left', 'top']) expect(chart[key]).toBe(initial[key])
      }
      await expect.poll(() => pixel(page, 100, 100)).toEqual([255, 255, 255])
      await expect.poll(() => pixel(page, 175, 100)).toEqual([255, 169, 185])
      await page.screenshot({ path: testInfo.outputPath('chart-editor.png') })
      await panel(page).getByRole('button', { name: 'Close', exact: true }).click()
      await page.evaluate(async () => {
        await window.__doory!.saveNow()
        const saved = window.__doory!.saves.at(-1)!.document
        localStorage.setItem('doory.harness.doc', JSON.stringify(saved))
      })
      await openEditor(page, 'doc=stored')
      await expect.poll(() => pixel(page, 175, 100)).toEqual([255, 169, 185])
      await click(page, Number(initial.left), Number(initial.top))
      await edit(page).click()
      await expect(field(page, 'Label 3')).toHaveValue('March')
      await expect(field(page, 'Value 3')).toHaveValue('60')
      await panel(page).getByRole('button', { name: 'Bar chart' }).click()
      expect(await data(page)).toEqual({ kind: 'bar', rows })
      await field(page, 'Value 1').fill('90')
      await expect.poll(() => pixel(page, 48, 45)).toEqual([122, 100, 224])
      expect(errors).toEqual([])
    })
  })
}

test('[layout] invalid input and incompatible switches preserve the last valid chart', async ({ page }) => {
  await openEditor(page, 'doc=blank&mode=account')
  await insert(page, 'line')
  const value = field(page, 'Value 1')
  const original = await data(page)
  await value.fill('-')
  await expect(value).toHaveAttribute('aria-invalid', 'true')
  expect(await data(page)).toEqual(original)
  await value.fill('-12.5')
  await panel(page).getByRole('button', { name: 'Pie chart' }).click()
  await expect(panel(page).getByRole('status')).toContainText('no negative values')
  expect((await data(page)).kind).toBe('line')
  await expect(value).toHaveValue('-12.5')
  await value.fill('5')
  await panel(page).getByRole('button', { name: 'Pie chart' }).click()
  for (let i = 5; i > 1; i--) await panel(page).getByRole('button', { name: `Remove row ${i}` }).click()
  await expect(panel(page).getByRole('button', { name: 'Remove row 1' })).toBeDisabled()
  await value.fill('0')
  await expect(value).toHaveAttribute('aria-invalid', 'true')
  await value.blur()
  await expect(value).toHaveValue('5')
  await expect.poll(() => pixel(page, 100, 100)).toEqual([122, 100, 224])
})

test('[layout] chart recoloring survives edits, switching and undo', async ({ page }) => {
  await openEditor(page, 'doc=blank')
  await insert(page, 'pie')
  await page.keyboard.press('Escape')
  await toolbarOf(page).getByTestId('ed-recolor').click()
  const palette = page.getByTestId('ed-recolor-pop')
  await palette.getByRole('button', { name: 'Recolor #7a64e0' }).click()
  await palette.getByRole('button', { name: 'Use #16a34a' }).click()
  await page.keyboard.press('Escape')
  await expect.poll(() => pixel(page, 175, 100)).toEqual([22, 163, 74])
  await edit(page).click()
  await field(page, 'Value 1').fill('80')
  await panel(page).getByRole('button', { name: 'Donut chart' }).click()
  await page.keyboard.press('Escape')
  await expect.poll(() => pixel(page, 175, 100)).toEqual([22, 163, 74])
  await expect.poll(() => pixel(page, 100, 100)).toEqual([255, 255, 255])
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await data(page)).kind).toBe('pie')
  expect((await data(page)).rows[0].value).toBe(80)
  await expect.poll(() => pixel(page, 112, 100)).toEqual([22, 163, 74])
})
