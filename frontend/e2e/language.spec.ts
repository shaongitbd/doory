import { expect, test } from '@playwright/test'
import { installMockApi, makeUser } from './support/mockApi'

test('English startup leaves the German bundles unloaded; both selectors switch and persist', async ({ page }) => {
  await installMockApi(page, { user: makeUser() })
  const germanRequests: string[] = []
  page.on('request', request => {
    if (/\/(?:de\.json|functions-de(?:\.ts|-[^/]+\.js)|de-[^/]+\.js)(?:\?|$)/.test(request.url())) germanRequests.push(request.url())
  })
  await page.goto('/')
  await expect(page.getByRole('combobox', { name: 'Language', exact: true })).toHaveValue('en')
  expect(germanRequests).toEqual([])
  await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('de')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expect(page.getByRole('banner').getByRole('link', { name: 'Funktionen', exact: true })).toBeVisible()
  expect(germanRequests.length).toBeGreaterThan(0)
  expect(await page.evaluate(() => localStorage.getItem('doory.locale'))).toBe('de')
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Sprache', exact: true })).toHaveValue('de')
  await page.goto('/settings')
  await expect(page.getByRole('heading', { name: 'Einstellungen', exact: true })).toBeVisible()
  const selector = page.getByRole('combobox', { name: 'Sprache', exact: true })
  await expect(selector).toHaveValue('de')
  await selector.selectOption('en')
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
  await page.getByRole('combobox', { name: 'Language / 语言 / 語言', exact: true }).selectOption('de')
  await expect(page.getByRole('heading', { name: 'Barrierefreiheit', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Sprache', exact: true })).toHaveValue('de')
  await page.getByRole('combobox', { name: 'Sprache', exact: true }).selectOption('en')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('doory.locale'))).toBe('en')
})

test('Italian: both selectors switch and persist, and unrelated bundles stay unloaded', async ({ page }) => {
  await installMockApi(page, { user: makeUser() })
  const otherRequests: string[] = []
  page.on('request', request => {
    if (/\/(?:de\.json|functions-de(?:\.ts|-[^/]+\.js)|de-[^/]+\.js|it\.json|functions-it(?:\.ts|-[^/]+\.js)|it-[^/]+\.js)(?:\?|$)/.test(request.url())) otherRequests.push(request.url())
  })
  await page.goto('/')
  expect(otherRequests).toEqual([])
  await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('it')
  await expect(page.locator('html')).toHaveAttribute('lang', 'it')
  await expect(page.getByRole('banner').getByRole('link', { name: 'Funzionalità', exact: true })).toBeVisible()
  expect(otherRequests.every(url => /it\.json|functions-it|\/it-/.test(url))).toBe(true)
  expect(await page.evaluate(() => localStorage.getItem('doory.locale'))).toBe('it')
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Lingua', exact: true })).toHaveValue('it')
  await page.goto('/settings')
  await expect(page.getByRole('heading', { name: 'Impostazioni', exact: true })).toBeVisible()
  await page.getByRole('combobox', { name: 'Lingua', exact: true }).selectOption('en')
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
  await page.getByRole('combobox', { name: 'Language / 语言 / 語言', exact: true }).selectOption('it')
  await expect(page.getByRole('heading', { name: 'Accessibilità', exact: true })).toBeVisible()
  await page.getByRole('combobox', { name: 'Lingua', exact: true }).selectOption('en')
  await page.reload()
  expect(await page.evaluate(() => localStorage.getItem('doory.locale'))).toBe('en')
})

test('Italian browser preference loads the catalog before the first page', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'it-CH' })
  const page = await context.newPage()
  try {
    await installMockApi(page)
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'it')
    await expect(page.getByRole('combobox', { name: 'Lingua', exact: true })).toHaveValue('it')
    await expect(page.getByRole('banner').getByRole('link', { name: 'Funzionalità', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'Crea un progetto', exact: true }).click()
    await expect(page.locator('[data-editor-root]')).toBeVisible()
    await expect(page.getByTestId('ed-share')).toHaveAccessibleName(/Condividi/)
  } finally { await context.close() }
})

test('German browser preference loads the catalog before the first page', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'de-AT' })
  const page = await context.newPage()
  try {
    await installMockApi(page)
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'de')
    await expect(page.getByRole('combobox', { name: 'Sprache', exact: true })).toHaveValue('de')
    await expect(page.getByRole('banner').getByRole('link', { name: 'Funktionen', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'Ein Design erstellen', exact: true }).click()
    await expect(page.locator('[data-editor-root]')).toBeVisible()
    await expect(page.getByTestId('ed-share')).toHaveAccessibleName(/Teilen/)
    await expect(page.getByRole('button', { name: 'Datei', exact: true })).toBeVisible()
  } finally { await context.close() }
})
