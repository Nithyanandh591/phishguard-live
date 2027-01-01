
/// <reference types="chrome" />
import { test, expect } from './fixtures'

test('re-blocks the known phishing host until proceed anyway bypasses to a stub', async ({ context, page, demoUrl }) => {
  const target = 'http://secure-demobank-login.xyz/'
  const worker = context.serviceWorkers()[0] ??
    await context.waitForEvent('serviceworker')

  // Simulate a normal server response delay.
  await context.route('http://secure-demobank-login.xyz/**', async route => {
    await new Promise(resolve => setTimeout(resolve, 800))
    await route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><h1>stub destination</h1>',
    })
  })

  // Identify this page's tab using a unique marker.
  const marker = `m${Date.now()}`
  await page.goto(`${demoUrl}/demobank/clean.html?marker=${marker}`)

  const tabId = await worker.evaluate(async m => {
    const tabs = await chrome.tabs.query({})
    return tabs.find(t => t.url?.includes(m))?.id ?? null
  }, marker)

  if (tabId === null) {
    throw new Error('Could not identify the test tab')
  }

  // Verify the pipeline stores a block verdict.
  await page.goto(target).catch(() => {})

  await expect.poll(async () => {
    const stored = await worker.evaluate(async id => {
      const key = `urlVerdict:${id}`
      const result = await chrome.storage.session.get(key) as Record<
        string,
        { verdict?: string } | undefined
      >
      return result[key]?.verdict ?? null
    }, tabId)

    return stored
  }).toBe('block')

  await expect(page).toHaveURL(/warning\.html\?.*verdict=block/)
  await expect(page.getByRole('heading', { name: 'This site was blocked' })).toBeVisible()

  const host = page.getByText('secure-demobank-login.xyz', { exact: true })
  await expect(host).toBeVisible()
  await expect(host).not.toHaveRole('link')
  await expect(page.getByText(/listed in the phishing blocklist/i)).toBeVisible()

  // Verify a fresh tab is also blocked.
  const secondPage = await context.newPage()
  await secondPage.goto(target).catch(() => {})

  await expect(secondPage).toHaveURL(/warning\.html\?.*verdict=block/)
  await expect(secondPage.getByRole('heading', {
    name: 'This site was blocked',
  })).toBeVisible()

  await secondPage.getByRole('button', { name: 'Proceed anyway' }).click()
  await expect(secondPage).toHaveURL(target)
  await expect(secondPage.getByRole('heading', { name: 'stub destination' })).toBeVisible()
})
