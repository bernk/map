import { test, expect } from './fixtures';

test.beforeEach(async ({ app }) => {
  await app.open();
  await app.import('skyline.gpx');
  await expect(app.chart()).toBeVisible();
});

test('scrubbing the profile shows elevation, time and distance at that spot', async ({ app, page }) => {
  const box = (await app.chart().boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
  const readout = page.locator('.ep-readout');
  await expect(readout).toContainText('Elevation');
  await expect(readout).toContainText('Elapsed');
  await expect(page.locator('.scrub-marker')).toBeVisible();
  await expect(page.locator('.scrub-marker .marker-label')).toContainText('ft');
});

test('a reference point measures the stretch to the scrubber', async ({ app, page }) => {
  const box = (await app.chart().boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.click(box.x + box.width * 0.2, y);
  await page.mouse.move(box.x + box.width * 0.6, y);
  await expect(page.locator('.ref-chip')).toBeVisible();
  const readout = page.locator('.ep-readout');
  for (const label of ['Distance', 'Gain', 'Loss', 'Time']) await expect(readout).toContainText(label);
  await expect(page.locator('.ref-marker')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.locator('.ref-chip')).toHaveCount(0);
});

test('arrow keys step along the profile', async ({ app, page }) => {
  await app.chart().focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.scrub-marker')).toBeVisible();
  const first = await page.locator('.ep-readout').textContent();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.locator('.ep-readout')).not.toHaveText(first!);
});

test('time can be the profile axis for tracks', async ({ page }) => {
  await page.getByRole('button', { name: 'Time', exact: true }).click();
  await expect(page.locator('.ep-chart')).toContainText('1:30');
});
