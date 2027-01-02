import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { expect, test } from '@playwright/test'
import type { DoryDocument } from '../../src/types/document'
import { closeFind, findInput, findPanel, matchCount, openFind, openFindDesign } from './findReplaceFixtures'
import { openDownloadDialog, openEditor } from './helpers'

for (const viewport of [{ width: 1440, height: 900 }, { width: 820, height: 1180 }, { width: 390, height: 844 }]) {
  test.describe(`[layout] find and replace at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport, hasTouch: viewport.width < 1000, isMobile: viewport.width < 1000 })

    test('finds, navigates, replaces, undoes and exports through the UI', async ({ page }, testInfo) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await openFindDesign(page)
      await openFind(page)
      const panel = findPanel(page)
      await findInput(page).fill('Summer Sale 2026')
      await expect(matchCount(page)).toHaveText('1 / 5')
      await panel.getByRole('checkbox', { name: 'Match case' }).check()
      await expect(matchCount(page)).toHaveText('1 / 4')
      await panel.getByRole('checkbox', { name: 'Match case' }).uncheck()
      await panel.getByRole('combobox', { name: 'Search in' }).selectOption('page')
      await expect(matchCount(page)).toHaveText('1 / 3')
      await panel.getByRole('combobox', { name: 'Search in' }).selectOption('all')
      await findInput(page).press('Enter')
      await findInput(page).press('Enter')
      await findInput(page).press('Enter')
      await expect(matchCount(page)).toHaveText('4 / 5')
      await expect(panel.getByTestId('find-replace-result')).toContainText('Page 2')
      await expect(findInput(page)).toBeFocused()
      await findInput(page).press('Shift+Enter')
      await expect(matchCount(page)).toHaveText('3 / 5')
      await findInput(page).fill('Summer')
      await findInput(page).fill('Summer Sale 2026')
      await expect(matchCount(page)).toHaveText('1 / 5')
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await page.screenshot({ path: testInfo.outputPath('find-replace-panel.png') })
      await panel.getByRole('textbox', { name: 'Replace with' }).fill('Winter Sale 2027')
      await panel.getByRole('button', { name: 'Replace', exact: true }).click()
      await expect(matchCount(page)).toHaveText('1 / 4')
      await panel.getByRole('button', { name: 'Replace all', exact: true }).click()
      await expect(matchCount(page)).toHaveText('1 / 2')
      await expect(panel.getByRole('button', { name: 'Replace all', exact: true })).toBeDisabled()
      await closeFind(page)
      await page.getByRole('button', { name: /^Undo/ }).click()
      await openFind(page)
      await findInput(page).fill('Summer Sale 2026')
      await expect(matchCount(page)).toHaveText('1 / 4')
      await closeFind(page)
      await page.getByRole('button', { name: /^Redo/ }).click()
      await openFind(page)
      await findInput(page).fill('Winter Sale 2027')
      await expect(matchCount(page)).toHaveText('1 / 3')
      await page.screenshot({ path: testInfo.outputPath('find-replace-result.png') })
      await page.evaluate(async () => {
        await window.__doory!.saveNow()
        const saved = window.__doory!.saves.at(-1)!.document
        if (/"(?:searchMatch|textEditLocks|findRequest)"/.test(JSON.stringify(saved))) throw new Error('Search UI state leaked into the saved design')
        localStorage.setItem('doory.harness.doc', JSON.stringify(saved))
      })
      await openEditor(page, 'doc=stored&mode=account')
      await openFind(page)
      await findInput(page).fill('Winter Sale 2027')
      await expect(matchCount(page)).toHaveText('1 / 3')
      await closeFind(page)

      await openDownloadDialog(page)
      const download = page.getByRole('dialog', { name: 'Download', exact: true })
      await download.getByRole('radio', { name: /^SVG/ }).check()
      const pending = page.waitForEvent('download')
      await download.getByRole('button', { name: /^Download/ }).click()
      const file = await pending
      const entries = Object.entries(unzipSync(await readFile((await file.path())!))).filter(([name]) => name.endsWith('.svg'))
      expect(entries).toHaveLength(3)
      const svg = await page.evaluate((files) => files.map((xml) => {
        const doc = new DOMParser().parseFromString(xml, 'image/svg+xml')
        if (doc.querySelector('parsererror')) throw new Error('Invalid SVG')
        return { text: [...doc.querySelectorAll('text')].map((el) => el.textContent).join(' '),
          fills: [...doc.querySelectorAll('text, tspan')].map((el) => (el as SVGElement).style.fill).filter(Boolean) }
      }), entries.map(([, bytes]) => Buffer.from(bytes).toString('utf8')))
      expect(svg.map((s) => s.text).join(' ').match(/Winter Sale 2027/g)).toHaveLength(3)
      expect(svg.map((s) => s.text).join(' ').match(/Summer Sale 2026/g)).toHaveLength(1)
      for (const exported of svg) {
        expect(exported.fills).toContain('rgb(185, 28, 28)')
        expect(exported.fills.every((color) => ['rgb(185, 28, 28)', 'rgb(22, 78, 99)'].includes(color))).toBe(true)
      }
      expect(errors).toEqual([])
    })

    test('supports read-only search, keyboard dismissal and the editor shortcut', async ({ page }) => {
      await openFindDesign(page, true)
      await openFind(page, true)
      await findInput(page).fill('Summer')
      await expect(matchCount(page)).toHaveText('1 / 5')
      await expect(findPanel(page).getByRole('button', { name: 'Replace all', exact: true })).toBeDisabled()
      await expect(findPanel(page).getByRole('textbox', { name: 'Replace with' })).toBeDisabled()
      await findInput(page).press('Escape')
      await expect(findPanel(page)).toHaveCount(0)
      await page.keyboard.press('Control+f')
      await expect(findInput(page)).toBeFocused()
      await findInput(page).fill('Absent')
      await expect(matchCount(page)).toHaveText('No matches')
      await expect(findPanel(page).getByRole('button', { name: 'Next match' })).toBeDisabled()
    })
  })
}

test('[engine] updates open search results when a collaborator changes text and edit locks', async ({ page }) => {
  await openFindDesign(page)
  await openFind(page)
  await findInput(page).fill('Summer Sale 2026')
  await expect(matchCount(page)).toHaveText('1 / 5')
  await page.evaluate(async () => {
    const e = (window as unknown as { __doory_collab: { engine: {
      getDocument(): DoryDocument
      applyRemoteDocument(doc: DoryDocument): Promise<void>
      setRemoteEditLocks(locks: Map<string, Set<string>>): void
    } } }).__doory_collab.engine
    const doc = structuredClone(e.getDocument())
    doc.pages[0].objects[0].text = 'Autumn Sale 2028'
    await e.applyRemoteDocument(doc)
    e.setRemoteEditLocks(new Map([['p2', new Set(['group'])], ['p3', new Set(['text'])]]))
  })
  await expect(matchCount(page)).toHaveText('1 / 4')
  await expect(findPanel(page).getByRole('button', { name: 'Replace all', exact: true })).toBeDisabled()
  await findInput(page).fill('Autumn Sale 2028')
  await expect(matchCount(page)).toHaveText('1 / 1')
  await expect(findPanel(page).getByRole('button', { name: 'Replace', exact: true })).toBeEnabled()
  await findPanel(page).getByRole('textbox', { name: 'Replace with' }).focus()
  await page.keyboard.press('Control+f')
  await expect(findInput(page)).toBeFocused()
})

test('[engine] PNG and PDF downloads contain the replaced headline at the expected position and color', async ({ page }) => {
  await openFindDesign(page)
  await openFind(page)
  await findInput(page).fill('Summer Sale 2026')
  await findPanel(page).getByRole('textbox', { name: 'Replace with' }).fill('Winter Sale 2027')
  await findPanel(page).getByRole('button', { name: 'Replace all', exact: true }).click()
  await expect(matchCount(page)).toHaveText('1 / 2')
  await closeFind(page)
  for (const format of ['PNG', 'PDF']) {
    await openDownloadDialog(page)
    const dialog = page.getByRole('dialog', { name: 'Download', exact: true })
    await dialog.getByRole('radio', { name: new RegExp(`^${format}`) }).check()
    const pending = page.waitForEvent('download')
    await dialog.getByRole('button', { name: /^Download/ }).click()
    const file = await pending
    const bytes = await readFile((await file.path())!)
    let image: Buffer
    if (format === 'PNG') {
      const pages = Object.entries(unzipSync(bytes)).filter(([name]) => name.endsWith('.png'))
      expect(pages).toHaveLength(3)
      image = Buffer.from(pages[0][1])
    } else {
      expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
      const start = bytes.indexOf(Buffer.from([0xff, 0xd8, 0xff]))
      const end = bytes.indexOf(Buffer.from([0xff, 0xd9]), start)
      expect(start).toBeGreaterThan(0)
      expect(end).toBeGreaterThan(start)
      image = bytes.subarray(start, end + 2)
    }
    const pixels = await page.evaluate(async ({ base64, format }) => {
      const img = new Image()
      img.src = `data:image/${format === 'PNG' ? 'png' : 'jpeg'};base64,${base64}`
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 800
      canvas.height = 600
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, 800, 600)
      const data = ctx.getImageData(0, 0, 800, 600).data
      let red = 0, teal = 0, left = 800, right = 0, top = 600
      // The replacement inherits red from its first character. An old render would retain teal in "Sale 2026".
      for (let y = 90; y < 170; y++) for (let x = 70; x < 650; x++) {
        const at = (y * 800 + x) * 4
        const [r, g, b] = data.subarray(at, at + 3)
        if (r > 100 && g < 100 && b < 100 && r > g * 1.6 && r > b * 1.6) {
          red++
          left = Math.min(left, x)
          right = Math.max(right, x)
          top = Math.min(top, y)
        }
        if (r < 70 && g > 45 && b > 45 && b > r * 1.4) teal++
      }
      return { red, teal, left, right, top }
    }, { base64: image.toString('base64'), format })
    expect(pixels.red, `${format} red headline`).toBeGreaterThan(150)
    expect(pixels.teal, `${format} stale text color`).toBeLessThan(5)
    expect(pixels.left).toBeGreaterThanOrEqual(85)
    expect(pixels.left).toBeLessThan(110)
    expect(pixels.right).toBeGreaterThan(280)
    expect(pixels.right).toBeLessThan(600)
    expect(pixels.top).toBeGreaterThanOrEqual(95)
    expect(pixels.top).toBeLessThan(130)
  }
})
