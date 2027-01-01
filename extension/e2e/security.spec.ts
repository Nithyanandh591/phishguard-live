import { test, expect } from './fixtures'

test('rejects content-script-only PAGE_VERDICT from options page', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  const response = await page.evaluate(async () => chrome.runtime.sendMessage({
    type: 'PAGE_VERDICT', version: 1, score: 0.9, reasons: ['HIDDEN_IFRAME'],
  }))
  expect(response).toMatchObject({ ok: false })
})
