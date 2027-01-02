import type { DoryDocument } from '../../src/types/document'
import { expect, type Page } from '@playwright/test'
import { openEditor } from './helpers'

export function findReplaceDocument(): DoryDocument {
  const text = { type: 'textbox', text: 'Summer Sale 2026', width: 500, height: 70, fontSize: 32, fontFamily: 'Inter', fill: '#164e63', left: 90, top: 100, originX: 'left', originY: 'top',
    styles: [{ start: 0, end: 6, style: { fill: '#b91c1c', fontWeight: 700 } }] }
  return { schemaVersion: 1, width: 800, height: 600, unit: 'px', pages: [
    { id: 'p1', name: 'First', background: { type: 'solid', color: '#ffffff' }, objects: [
      { ...text, id: 'text' }, { ...text, id: 'locked', top: 260, locked: true }, { ...text, id: 'hidden', visible: false },
    ] },
    { id: 'p2', name: 'Grouped', background: { type: 'solid', color: '#ffffff' }, objects: [
      { id: 'group', type: 'group', left: 90, top: 100, width: 500, height: 80, originX: 'left', originY: 'top', objects: [{ ...text, id: 'text', left: -250, top: -40 }] },
    ] },
    { id: 'p3', name: 'Last', background: { type: 'solid', color: '#ffffff' }, objects: [{ ...text, id: 'text', text: 'SUMMER SALE 2026' }] },
  ] }
}

export async function openFindDesign(page: Page, readOnly = false) {
  await page.addInitScript((doc) => {
    if (!localStorage.getItem('doory.harness.doc')) localStorage.setItem('doory.harness.doc', JSON.stringify(doc))
  }, findReplaceDocument())
  await openEditor(page, `doc=stored&mode=${readOnly ? 'shared-view' : 'account'}`)
  await page.locator('[data-artboard]').first().scrollIntoViewIfNeeded()
}

export const findPanel = (page: Page) => page.getByTestId('find-replace-panel')
export const findInput = (page: Page) => findPanel(page).getByRole('textbox', { name: 'Find text', exact: true })
export const matchCount = (page: Page) => findPanel(page).getByRole('status', { name: 'Matches', exact: true })

export async function openFind(page: Page, readOnly = false) {
  if (await page.getByTestId('ed-more').isVisible()) await page.getByTestId('ed-more').click()
  else await page.getByTestId(readOnly ? 'ed-menu-view' : 'ed-menu-edit').click()
  await page.getByRole('menuitem', { name: /Find and replace/ }).click()
  await expect(findPanel(page)).toBeVisible()
}

export async function closeFind(page: Page) {
  const sheet = page.getByTestId('sheet-close')
  await (await sheet.isVisible() ? sheet : page.getByTestId('sidebar-close')).click()
  await expect(findPanel(page)).toHaveCount(0)
}
