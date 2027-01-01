import { test, expect } from './fixtures'

test('does not redirect an ordinary demo page to warning page', async ({ page, demoUrl }) => {
  await page.goto(`${demoUrl}/demobank/clean.html`)
  await expect(page).toHaveURL(`${demoUrl}/demobank/clean.html`)
  await expect(page.getByRole('heading', { name: 'Clean demo page' })).toBeVisible()
})
