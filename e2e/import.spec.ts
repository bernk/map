import { test, expect } from './fixtures';

test('imports a GPX track with its waypoints and opens the track', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx');
  await expect(app.toasts()).toContainText('Imported 3 items');
  // The only path is opened, with its stats and profile.
  await expect(page.locator('.name-input')).toHaveValue('Skyline Trail Loop');
  await expect(page.locator('.stat-grid')).toContainText('Distance');
  await expect(page.locator('.stat-grid')).toContainText('Moving time');
  await expect(page.locator('.track-detail')).toContainText('656 points');
  await expect(app.chart()).toBeVisible();

  await app.backToList();
  await expect(app.rows()).toHaveCount(3);
  await expect(app.row('Skyline Trail Loop')).toContainText('mi');
  await expect(app.row('Panorama Point')).toBeVisible();
});

test('imports several files as one undo step', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx', 'skyline-route.gpx');
  await expect(app.toasts()).toContainText('Imported 4 items');
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /Import 2 files/);
});

test("explains files it can't import", async ({ app }) => {
  await app.open();
  await app.import('notes.txt');
  await expect(app.toasts()).toContainText("Can't import notes.txt");
  await expect(app.rows()).toHaveCount(0);
});

test('fills in elevation for a route from terrain data', async ({ app, page }) => {
  await app.open();
  await app.import('skyline-route.gpx');
  await expect(page.locator('.track-detail')).toContainText('Elevation from terrain data', { timeout: 20_000 });
  await expect(page.locator('.stat-grid')).toContainText('Elevation gain');
});
