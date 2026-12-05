import { test, expect } from './fixtures';

test('on a phone, importing shows the path on the map with its profile', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx');
  // The sidebar gets out of the way so the map and profile are visible.
  await expect(page.locator('.sidebar')).toHaveCount(0);
  await expect(app.chart()).toBeVisible();
  const box = (await app.chart().boundingBox())!;
  await page.touchscreen.tap(box.x + box.width * 0.3, box.y + box.height / 2);
  await expect(page.locator('.ref-chip')).toBeVisible();
  await expect(page.locator('.ref-chip')).toContainText('Ref');
});

test('on a phone, undo is reachable without a keyboard', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx');
  await page.getByTitle('Show sidebar').tap();
  await page.getByRole('button', { name: 'Delete' }).tap();
  await expect(app.toasts().filter({ hasText: 'Deleted' })).toBeVisible();
  await page.locator('.app-header').getByRole('button', { name: 'Undo', exact: true }).tap();
  await expect(page.locator('.name-input')).toHaveCount(0); // back on the list, item restored
  expect(await app.names()).toContain('Skyline Trail Loop');
});
