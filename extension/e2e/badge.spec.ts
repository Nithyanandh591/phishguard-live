/// <reference types="chrome" />
import { test, expect } from './fixtures'

test('updates badge through warning and allow verdicts for local pages', async ({ context, demoUrl }) => {
  const page = await context.newPage()
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker')
  const readBadge = async (base: string) => worker.evaluate(async url => {
    const [tab] = await chrome.tabs.query({ url: `${url}/*` })
    if (tab?.id === undefined) throw new Error(`No tab found for ${url}`)
    const [text, color] = await Promise.all([
      chrome.action.getBadgeText({ tabId: tab.id }),
      chrome.action.getBadgeBackgroundColor({ tabId: tab.id }),
    ])
    return { text, color }
  }, base)
  await page.goto(`${demoUrl}/demobank/login.html`)
  await expect.poll(() => readBadge(demoUrl)).toMatchObject({ text: '!', color: [198, 40, 40, 255] })
  await page.goto(`${demoUrl}/demobank/clean.html`)
  await expect.poll(() => readBadge(demoUrl)).toMatchObject({ text: '!', color: [230, 149, 0, 255] })
  const localhostUrl = new URL(demoUrl)
  localhostUrl.hostname = 'localhost'
  await page.goto(`${localhostUrl.origin}/demobank/clean.html`)
  await expect.poll(async () =>
    (await readBadge(localhostUrl.origin)).text
  ).toBe('')
  // 127.0.0.1 produces an IP_HOST verdict (red for the login page, amber URL-stage warn for clean); localhost has an allow verdict and clears the badge.
})
