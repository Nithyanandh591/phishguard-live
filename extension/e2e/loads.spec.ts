import { test, expect } from './fixtures'

test('loads extension and options page without worker errors', async ({ context, extensionId, workerErrors }) => {
  expect(context.serviceWorkers().length).toBeGreaterThan(0)
  expect(extensionId).not.toBe('')
  const page = await context.newPage()
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  await expect(page).toHaveURL(`chrome-extension://${extensionId}/options.html`)
  await expect(page.getByRole('heading', { name: 'Settings and history' })).toBeVisible()
  expect(workerErrors).toEqual([])
})
