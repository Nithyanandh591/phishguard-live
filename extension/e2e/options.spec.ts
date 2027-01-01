import { test, expect } from './fixtures'

test('manages trusted hosts with validation', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  const trusted = page.getByRole('region', { name: 'Trusted sites' })
  const input = trusted.getByLabel('Hostname')
  await input.fill('example.com')
  await trusted.getByRole('button', { name: 'Add host' }).click()
  await expect(trusted.getByText('example.com', { exact: true })).toHaveCount(1)
  await input.fill('com')
  await trusted.getByRole('button', { name: 'Add host' }).click()
  await expect(trusted.getByRole('alert')).toBeVisible()
  await input.fill('example.com')
  await trusted.getByRole('button', { name: 'Add host' }).click()
  await expect(trusted.getByRole('alert')).toBeVisible()
  await trusted.getByRole('button', { name: 'Remove' }).click()
  await expect(trusted.getByText('No hosts added.')).toBeVisible()
})
