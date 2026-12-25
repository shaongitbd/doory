/** [engine] One finger on a phone: on an object it moves the object, anywhere else it scrolls. Real touches (CDP), so the browser scrolls by itself. */
import { type CDPSession, expect, test, type Page } from '@playwright/test'
import { addShape, openEditor, pageObjects, toClient } from './helpers'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

type Point = { x: number; y: number }

const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Point[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: touchPoints.map((p, id) => ({ ...p, id })) })

async function swipeUp(page: Page, cdp: CDPSession, from: Point, by: number): Promise<void> {
  await touch(cdp, 'touchStart', [from])
  for (let i = 1; i <= 10; i++) {
    await touch(cdp, 'touchMove', [{ x: from.x, y: from.y - (by * i) / 10 }])
    await page.waitForTimeout(16)
  }
  await touch(cdp, 'touchEnd', [])
  await page.waitForTimeout(300)
}

const scroller = (page: Page) =>
  page.evaluate(() => {
    let el = document.querySelector<HTMLElement>('.doory-canvas')
    while (el && !/auto|scroll/.test(getComputedStyle(el).overflowY)) el = el.parentElement
    return { top: el!.scrollTop, height: el!.scrollHeight }
  })
const scrollTop = async (page: Page) => (await scroller(page)).top
const top = async (page: Page) => (await pageObjects(page))[0].top as number
const centre = async (page: Page) => {
  const o = (await pageObjects(page))[0]
  return toClient(page, o.left as number, o.top as number)
}

/** A tall page with a rectangle in its middle that is not selected, zoomed in so that there is something to scroll. */
async function open(page: Page, saved?: string): Promise<CDPSession> {
  await openEditor(page, saved ?? 'doc=blank&w=1080&h=3200')
  if (!saved) await addShape(page, 'rect')
  await page.keyboard.press('Escape')
  for (let i = 0; i < 8; i++) {
    const { x, y } = await centre(page)
    await page.evaluate(([cx, cy]) => document.elementFromPoint(cx, cy)!.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true, clientX: cx, clientY: cy })), [x, y])
    await page.waitForTimeout(100)
  }
  await page.waitForTimeout(400)
  return page.context().newCDPSession(page)
}

test.describe('[engine] one finger on a phone', () => {
  test('moves an object that was not selected, and the page stays where it is', async ({ page }) => {
    const cdp = await open(page)
    const before = { top: await top(page), scroll: await scrollTop(page) }
    await swipeUp(page, cdp, await centre(page), 80)
    expect(await top(page)).toBeLessThan(before.top - 20)
    expect(await scrollTop(page)).toBe(before.scroll)
  })

  test('scrolls from an empty part of the page and from a locked object', async ({ page }) => {
    const cdp = await open(page)
    const before = await top(page)
    const at = await centre(page)
    let scroll = await scrollTop(page)
    await swipeUp(page, cdp, { x: at.x, y: at.y + 170 }, 80)
    expect(await scrollTop(page)).toBeGreaterThan(scroll + 30)

    const object = await centre(page)
    await page.touchscreen.tap(object.x, object.y)
    await page.keyboard.press('Alt+Shift+L')
    await expect.poll(async () => (await pageObjects(page))[0].locked).toBe(true)
    await page.keyboard.press('Escape')
    scroll = await scrollTop(page)
    await swipeUp(page, cdp, object, 80)
    expect(await scrollTop(page)).toBeGreaterThan(scroll + 30)
    expect(await top(page)).toBe(before)
  })

  test('scrolls from an object that covers the page until it is selected', async ({ page }) => {
    await page.addInitScript(() => {
      const rect = { id: 'cover', type: 'rect', originX: 'center', originY: 'center', left: 540, top: 1600, width: 1100, height: 3220, fill: '#d9d2f5', strokeWidth: 0, scaleX: 1, scaleY: 1 }
      localStorage.setItem('doory.harness.doc', JSON.stringify({ schemaVersion: 1, width: 1080, height: 3200, pages: [{ id: 'p1', background: { type: 'solid', color: '#ffffff' }, objects: [rect] }] }))
    })
    const cdp = await open(page, 'doc=stored')
    const before = await top(page)
    const at = await centre(page)
    const scroll = await scrollTop(page)
    await swipeUp(page, cdp, at, 80)
    expect(await scrollTop(page)).toBeGreaterThan(scroll + 30)
    expect(await top(page)).toBe(before)

    await page.touchscreen.tap(at.x, at.y)
    const selected = await scrollTop(page)
    await swipeUp(page, cdp, at, 80)
    expect(await scrollTop(page)).toBe(selected)
    expect(await top(page)).toBeLessThan(before - 20)
  })

  test('a second finger zooms, and the object that was being dragged is let go', async ({ page }) => {
    const cdp = await open(page)
    const before = await top(page)
    const a = await centre(page)
    const { height } = await scroller(page)
    const scale = (await toClient(page, 0, 1000)).y - (await toClient(page, 0, 0)).y
    await touch(cdp, 'touchStart', [a])
    for (let i = 1; i <= 5; i++) await touch(cdp, 'touchMove', [{ x: a.x, y: a.y - i * 4 }])
    await touch(cdp, 'touchStart', [{ x: a.x, y: a.y - 20 }, { x: a.x, y: a.y + 90 }])
    for (let i = 1; i <= 8; i++) {
      await touch(cdp, 'touchMove', [{ x: a.x, y: a.y - 20 - i * 10 }, { x: a.x, y: a.y + 90 + i * 10 }])
      await page.waitForTimeout(16)
    }
    await touch(cdp, 'touchEnd', [])
    await page.waitForTimeout(300)
    expect((await scroller(page)).height).toBeGreaterThan(height * 1.2)
    // Only the 20 px of the first finger alone.
    const moved = ((before - (await top(page))) * scale) / 1000
    expect(moved).toBeGreaterThan(10)
    expect(moved).toBeLessThan(25)
  })
})
