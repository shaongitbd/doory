/** Foundation API coverage. The Find and replace panel is a later change. Run with VITE_E2E=true. */
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { expect, test, type Page } from '@playwright/test'
import type { DoryDocument } from '../../src/types/document'
import type { Group, StaticCanvas } from 'fabric'
import { openDownloadDialog, openEditor } from './helpers'

// Restate the hook here because the e2e TypeScript project compiles independently of the app.
interface SearchMatch {
  pageId: string
  objectPath: string[]
  replaceable: boolean
}
interface SearchOptions {
  scope?: 'page' | 'all'
  pageId?: string
  matchCase?: boolean
}
interface TestView {
  settled(): Promise<void>
  canvas: StaticCanvas
}
interface TestWindow {
  __doory_collab: {
    engine: {
      textSearch: {
        find(query: string, options?: SearchOptions): SearchMatch[]
        replace(match: SearchMatch, replacement: string): Promise<number>
        replaceAll(query: string, replacement: string, options?: SearchOptions): Promise<number>
      }
      allViews(): TestView[]
      viewOf(id: string): TestView | undefined
      whenView(id: string): Promise<TestView>
      getDocument(): DoryDocument
      setLiveReadOnly(value: boolean): void
    }
  }
}

function design(): DoryDocument {
  const text = { type: 'textbox', text: 'Summer Sale 2026', width: 500, height: 70, fontSize: 32, fontFamily: 'Inter', fill: '#164e63', left: 90, top: 100, originX: 'left', originY: 'top',
    styles: [{ start: 0, end: 6, style: { fill: '#b91c1c', fontWeight: 700 } }] }
  return { schemaVersion: 1, width: 800, height: 600, unit: 'px', pages: [
    { id: 'p1', name: 'First', background: { type: 'solid', color: '#ffffff' }, objects: [
      { ...text, id: 'text' }, { ...text, id: 'locked', top: 260, locked: true },
    ] },
    { id: 'p2', name: 'Grouped', background: { type: 'solid', color: '#ffffff' }, objects: [
      { id: 'group', type: 'group', left: 90, top: 100, width: 500, height: 80, originX: 'left', originY: 'top',
        objects: [{ ...text, id: 'text', left: -250, top: -40 }] },
    ] },
    { id: 'p3', name: 'Last', background: { type: 'solid', color: '#ffffff' }, objects: [{ ...text, id: 'text', text: 'SUMMER SALE 2026' }] },
  ] }
}

async function open(page: Page, mode = 'account') {
  await page.addInitScript((doc) => {
    if (!localStorage.getItem('doory.harness.doc')) localStorage.setItem('doory.harness.doc', JSON.stringify(doc))
  }, design())
  await openEditor(page, `doc=stored&mode=${mode}`)
  await page.waitForFunction(() => !!(window as unknown as TestWindow).__doory_collab?.engine)
}

async function matches(page: Page, query: string) {
  return page.evaluate((q) => (window as unknown as TestWindow).__doory_collab.engine.textSearch.find(q), query)
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 820, height: 1180 }, { width: 390, height: 844 }]) {
  test.describe(`[engine] find and replace API at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport, hasTouch: viewport.width < 1000, isMobile: viewport.width < 1000 })

    test('replaces grouped text across pages, undoes once, saves and exports the new text', async ({ page }, testInfo) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await open(page)
      const initial = await matches(page, 'Summer Sale 2026')
      expect(initial).toHaveLength(4)
      expect(initial.filter((m) => m.replaceable)).toHaveLength(3)
      expect(initial[2].objectPath).toEqual(['group', 'text'])
      expect(await page.evaluate(async () => {
        const e = (window as unknown as TestWindow).__doory_collab.engine
        return e.textSearch.replace(e.textSearch.find('Summer Sale 2026')[0], 'Winter Sale 2027')
      })).toBe(1)
      expect(await page.evaluate(() => (window as unknown as TestWindow).__doory_collab.engine.textSearch.replaceAll('Summer Sale 2026', 'Winter Sale 2027'))).toBe(2)
      expect(await matches(page, 'Winter Sale 2027')).toHaveLength(3)
      expect(await matches(page, 'Summer Sale 2026')).toHaveLength(1)

      await page.getByRole('button', { name: /^Undo/ }).click()
      await expect.poll(async () => (await matches(page, 'Winter Sale 2027')).length).toBe(1)
      await page.getByRole('button', { name: /^Redo/ }).click()
      await expect.poll(async () => (await matches(page, 'Winter Sale 2027')).length).toBe(3)
      const state = await page.evaluate(async () => {
        const e = (window as unknown as TestWindow).__doory_collab.engine
        await Promise.all(e.allViews().map((v) => v.settled()))
        const doc = e.getDocument()
        return { doc, live: e.viewOf('p1')?.canvas.getObjects().map((o) => (o as unknown as { text: string }).text) }
      })
      expect(state.live).toEqual(['Winter Sale 2027', 'Summer Sale 2026'])
      expect(state.doc.pages[0].objects[0]).toMatchObject({ left: 90, top: 100, width: 500,
        styles: [{ start: 0, end: 16, style: { fill: '#b91c1c', fontWeight: 700 } }] })
      await page.screenshot({ path: testInfo.outputPath('find-replace-api.png') })
      await page.locator('[data-artboard]').nth(1).scrollIntoViewIfNeeded()
      const grouped = await page.evaluate(async () => {
        const e = (window as unknown as TestWindow).__doory_collab.engine
        const view = await e.whenView('p2')
        await view.settled()
        const group = view.canvas.getObjects()[0] as Group
        const child = group.getObjects()[0] as unknown as { text: string; getBoundingRect(): { left: number; top: number; width: number } }
        return { text: child.text, bounds: child.getBoundingRect() }
      })
      expect(grouped.text).toBe('Winter Sale 2027')
      expect(grouped.bounds.left).toBeCloseTo(90, 0)
      expect(grouped.bounds.top).toBeCloseTo(100, 0)
      expect(grouped.bounds.width).toBeGreaterThanOrEqual(500)
      await page.screenshot({ path: testInfo.outputPath('find-replace-group.png') })
      await page.evaluate(async () => {
        await window.__doory!.saveNow()
        localStorage.setItem('doory.harness.doc', JSON.stringify(window.__doory!.saves.at(-1)!.document))
      })
      await openEditor(page, 'doc=stored&mode=account')
      await page.waitForFunction(() => !!(window as unknown as TestWindow).__doory_collab?.engine)
      expect(await matches(page, 'Winter Sale 2027')).toHaveLength(3)

      await openDownloadDialog(page)
      const dialog = page.getByRole('dialog', { name: 'Download', exact: true })
      await dialog.getByRole('radio', { name: /^SVG/ }).check()
      const pending = page.waitForEvent('download')
      await dialog.getByRole('button', { name: /^Download/ }).click()
      const downloaded = await pending
      const entries = Object.entries(unzipSync(await readFile((await downloaded.path())!))).filter(([name]) => name.endsWith('.svg'))
      expect(entries).toHaveLength(3)
      const labels = await page.evaluate((svgs) => svgs.map((svg) => {
        const xml = new DOMParser().parseFromString(svg, 'image/svg+xml')
        if (xml.querySelector('parsererror')) throw new Error('Invalid exported SVG')
        return [...xml.querySelectorAll('text')].map((el) => el.textContent).join(' ')
      }), entries.map(([, bytes]) => Buffer.from(bytes).toString('utf8')))
      expect(labels.join(' ').match(/Winter Sale 2027/g)).toHaveLength(3)
      expect(labels.join(' ').match(/Summer Sale 2026/g)).toHaveLength(1)
      expect(errors).toEqual([])
    })

    test('honors page scope, case matching, stale results and literal Unicode text', async ({ page }) => {
      await open(page)
      const result = await page.evaluate(async () => {
        const e = (window as unknown as TestWindow).__doory_collab.engine
        const caseCount = e.textSearch.find('Summer', { matchCase: true }).length
        const stale = e.textSearch.find('Summer', { scope: 'page' })[0]
        const count = await e.textSearch.replaceAll('Summer', '👍🏽 café $&', { scope: 'page' })
        const rejected = await e.textSearch.replace(stale, 'Wrong')
        return { caseCount, count, rejected, literal: e.textSearch.find('👍🏽 café $&').length, rest: e.textSearch.find('Summer').length }
      })
      expect(result).toEqual({ caseCount: 3, count: 1, rejected: 0, literal: 1, rest: 3 })
      await page.evaluate(async () => {
        const e = (window as unknown as TestWindow).__doory_collab.engine
        e.setLiveReadOnly(true)
      })
      expect(await page.evaluate(() => (window as unknown as TestWindow).__doory_collab.engine.textSearch.replaceAll('Sale', 'Offer'))).toBe(0)
      expect(await matches(page, 'Sale')).toHaveLength(4)
    })
  })
}
