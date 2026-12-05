import { test, expect } from './fixtures';

test('measures the distance between two points', async ({ app, page }) => {
  await app.open();
  await page.getByRole('button', { name: /measure/i }).click();
  await expect(page.locator('.measure-banner')).toBeVisible();
  await page.mouse.click(700, 300);
  await page.mouse.click(900, 450);
  await expect(page.locator('.measure-label')).toHaveText(/\d.*(mi|ft)/);
  await page.keyboard.press('Escape');
  await expect(page.locator('.measure-banner')).toHaveCount(0);
});
