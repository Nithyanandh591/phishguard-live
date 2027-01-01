import { test, expect } from './fixtures'

test('shows the cross-site password form reason on login page', async ({ page, demoUrl }) => {
  await page.goto(`${demoUrl}/demobank/login.html`)
  const banner = page.getByRole('status').filter({ hasText: 'PhishGuard detected page risks' })
  await expect(banner).toBeVisible()
  await expect(banner.getByText(/password form sends data to a different website/i)).toBeVisible()
})

test('shows no banner on clean page', async ({ page, demoUrl }) => {
  await page.goto(`${demoUrl}/demobank/clean.html`)
  await expect(page.getByRole('status').filter({ hasText: 'PhishGuard detected page risks' })).toHaveCount(0)
})

test('hidden iframe demo shows hidden iframe and brand mismatch reasons', async ({ page, demoUrl }) => {
  await page.goto(`${demoUrl}/demobank/hidden-iframe.html`)
  const banner = page.getByRole('status').filter({ hasText: 'PhishGuard detected page risks' })
  await expect(banner).toBeVisible()
  await expect(banner.getByText(/hidden.*iframe/i)).toBeVisible()
  await expect(banner.getByText(/brand.*domain|brand.*mismatch/i)).toBeVisible()
})

test('strict sensitivity shows a neutral hidden-frame score of 0.45', async ({ context, page, demoUrl, extensionId }) => {
  const frameUrl = new URL(demoUrl)
  frameUrl.port = String(Number(frameUrl.port) + 1)
  const pageUrl = `${demoUrl}/neutral-hidden-frame`
  await context.route(pageUrl, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>Member portal</title><h1>Sign in</h1><iframe title="Embedded content" src="${frameUrl.origin}/frame" style="display:none"></iframe><form action="/collect" method="post"><input type="password" name="p"></form>` }))
  await context.route(`${frameUrl.origin}/frame`, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Frame</title>' }))
  await page.goto(pageUrl)
  const banner = page.getByRole('status').filter({ hasText: 'PhishGuard detected page risks' })
  // Cross-site hidden iframe contributes 0.20 plus the hidden-frame/password bonus of 0.25 = 0.45; below balanced 0.50 and above strict 0.40.
  await expect.poll(async () => banner.count()).toBe(0)
  const options = await context.newPage()
  await options.goto(`chrome-extension://${extensionId}/options.html`)
  await options.getByLabel('Detection sensitivity').selectOption('strict')
  await options.getByRole('button', { name: 'Save settings' }).click()
  await expect(options.getByText('Settings saved.', { exact: true })).toBeVisible()
  await page.bringToFront()
  await expect(banner).toBeVisible()
  await expect(banner.getByText(/hidden.*iframe/i)).toBeVisible()
  await expect(banner.getByText(/brand.*domain|brand.*mismatch/i)).toHaveCount(0)
})
