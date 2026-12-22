/**
 * [engine] Export output (file formats, sizes, page ranges). The Download dialog is reusable in any chrome; only the button that opens it is layout specific.
 * [engine] specs must keep passing in any chrome; [layout] specs target the current UI and are to be rewritten with it.
 */
import { type Download, type Page, expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { openDownloadDialog, openEditor, openTool, toolbarOf } from './helpers'

async function download(page: Page, format: string, configure?: () => Promise<void>): Promise<{ file: Download; bytes: Buffer }> {
  await openDownloadDialog(page)
  const dialog = page.getByRole('dialog', { name: 'Download' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('radio', { name: new RegExp(`^${format}`) }).check()
  if (configure) await configure()
  const pending = page.waitForEvent('download', { timeout: 30_000 })
  await dialog.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await pending
  const path = await file.path()
  return { file, bytes: await readFile(path) }
}

test.describe('[engine] export', () => {
  test('a styled chart keeps its colors, positions and formatted values in downloads', async ({ page }) => {
    await openEditor(page, 'doc=blank&w=800&h=800')
    await openTool(page, 'shapes')
    await page.getByTestId('chart-bar').click()
    await toolbarOf(page).getByTestId('ed-chart-data').click()
    await page.getByRole('textbox', { name: 'Label 1' }).fill('A&B')
    await page.getByRole('textbox', { name: 'Value 1' }).fill('25')
    await page.keyboard.press('Escape')
    await toolbarOf(page).getByTestId('ed-chart-style').click()
    const options = page.getByTestId('ed-chart-style-pop')
    await options.getByRole('button', { name: 'Ocean' }).click()
    await options.getByLabel('Data values').check()
    await options.getByRole('combobox', { name: 'Value format' }).selectOption('percent')
    await options.getByRole('combobox', { name: 'Decimals' }).selectOption('1')
    await page.keyboard.press('Escape')

    for (const format of ['PNG', 'JPG', 'SVG', 'PDF']) {
      const { bytes } = await download(page, format)
      let image = bytes
      let mime = format === 'PNG' ? 'image/png' : 'image/jpeg'
      if (format === 'PDF') {
        // The browser PDF contains a JPEG of the page. Check its actual content as well as the container.
        expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
        const start = bytes.indexOf(Buffer.from([0xff, 0xd8, 0xff]))
        const end = bytes.indexOf(Buffer.from([0xff, 0xd9]), start)
        expect(start).toBeGreaterThan(0)
        expect(end).toBeGreaterThan(start)
        image = bytes.subarray(start, end + 2)
      }
      if (format === 'SVG') {
        mime = 'image/svg+xml'
        const svg = bytes.toString('utf8')
        const result = await page.evaluate((xml) => {
          const doc = new DOMParser().parseFromString(xml, 'image/svg+xml')
          return {
            invalid: !!doc.querySelector('parsererror, image, script'),
            labels: [...doc.querySelectorAll('text')].map((el) => el.textContent?.trim()),
            bars: doc.querySelectorAll('rect').length,
          }
        }, svg)
        expect(result.invalid).toBe(false)
        expect(result.bars).toBeGreaterThanOrEqual(4)
        expect(result.labels).toEqual(expect.arrayContaining(['A&B', '10.4%', '37.5%']))
      }
      const colors = await page.evaluate(async (url) => {
        const img = new Image()
        img.src = url
        await img.decode()
        const surface = document.createElement('canvas')
        surface.width = surface.height = 800
        const ctx = surface.getContext('2d')!
        ctx.drawImage(img, 0, 0, 800, 800)
        // The chart is 224 px wide, centred on the 800 px page. Sample bar 1, above bar 1 and inside bar 4.
        return [[334, 450], [334, 380], [475, 360]].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3))
      }, `data:${mime};base64,${image.toString('base64')}`)
      const expected = [[23, 107, 135], [255, 255, 255], [131, 210, 207]]
      for (const [i, rgb] of colors.entries()) {
        for (const [j, channel] of rgb.entries()) {
          expect(Math.abs(channel - expected[i][j]), `${format} sample ${i} channel ${j}`).toBeLessThanOrEqual(mime === 'image/jpeg' ? 12 : 1)
        }
      }
    }
  })

  test('PNG at 2x has the right pixel size and real content', async ({ page }) => {
    await openEditor(page, 'doc=demo')
    const { file, bytes } = await download(page, 'PNG', async () => {
      await page.getByRole('dialog', { name: 'Download' }).getByRole('radio', { name: '2×' }).check()
      await page.getByRole('dialog', { name: 'Download' }).getByRole('radio', { name: 'Current page' }).check()
    })
    expect(file.suggestedFilename()).toMatch(/\.png$/)
    expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const doc = await page.evaluate(() => ({ w: window.__doory!.getDocument().width, h: window.__doory!.getDocument().height }))
    expect(bytes.readUInt32BE(16)).toBe(doc.w * 2)
    expect(bytes.readUInt32BE(20)).toBe(doc.h * 2)
    expect(bytes.length).toBeGreaterThan(20_000)
  })

  test('JPG, SVG and PDF are produced and look like their formats', async ({ page }) => {
    await openEditor(page, 'doc=demo')
    const jpg = await download(page, 'JPG', async () => {
      await page.getByRole('dialog', { name: 'Download' }).getByRole('radio', { name: 'Current page' }).check()
    })
    expect([...jpg.bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])

    const svg = await download(page, 'SVG', async () => {
      await page.getByRole('dialog', { name: 'Download' }).getByRole('radio', { name: 'Current page' }).check()
    })
    const text = svg.bytes.toString('utf8')
    expect(text).toMatch(/^<\?xml|^<svg/)
    expect(text).toContain('<svg')
    expect(text.toLowerCase()).not.toContain('<script')
    expect(text).not.toMatch(/href="(?:blob|idb):/)

    const pdf = await download(page, 'PDF', async () => {
      await page.getByRole('dialog', { name: 'Download' }).getByRole('radio', { name: 'Current page' }).check()
    })
    expect(pdf.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(pdf.bytes.length).toBeGreaterThan(5_000)
  })

  test('multi-page selection downloads one ZIP with a file per page and validates page ranges', async ({ page }) => {
    await openEditor(page, 'doc=blank')
    for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Add page', exact: true }).last().click()
    await expect(page.locator('[data-artboard]')).toHaveCount(3)
    await openDownloadDialog(page)
    const dialog = page.getByRole('dialog', { name: 'Download' })
    await dialog.getByRole('radio', { name: /^PNG/ }).check()
    await dialog.getByRole('radio', { name: 'Select pages' }).check()
    await dialog.getByRole('textbox', { name: 'Select pages' }).fill('9')
    await expect(dialog.getByRole('alert')).toContainText('Enter page numbers')
    await expect(dialog.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
    await dialog.getByRole('textbox', { name: 'Select pages' }).fill('1, 3')
    const names: string[] = []
    page.on('download', (d) => names.push(d.suggestedFilename()))
    await dialog.getByRole('button', { name: 'Download', exact: true }).click()
    await expect.poll(() => names.length, { timeout: 15_000 }).toBe(1)
    expect(names[0]).toMatch(/\.zip$/)
  })

  test('the server PDF option only appears when the adapter provides it', async ({ page }) => {
    await openEditor(page, 'doc=blank')
    await openDownloadDialog(page)
    const dialog = page.getByRole('dialog', { name: 'Download' })
    await expect(dialog.getByRole('radio', { name: /^PNG/ })).toBeVisible()
    await expect(dialog.getByRole('radio', { name: /Print-quality PDF/ })).toHaveCount(0)
  })
})
