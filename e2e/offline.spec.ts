import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, expect } from './fixtures';
import { serveFolder } from './staticServer';

test('opens and works offline after one visit', async ({ app, page, context }) => {
  await app.open();
  await app.import('skyline.gpx');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.reload();
  await app.ready();
  await expect(page.locator('.offline-badge')).toBeVisible();
  await app.backToList();
  await expect(app.rows()).toHaveCount(3);
  await app.row('Skyline Trail Loop').click();
  await expect(app.chart()).toBeVisible();

  // Any address in the app works offline, not just the one visited.
  await page.goto('/?from=bookmark#here');
  await app.ready();
  await expect(app.rows()).toHaveCount(3);

  await context.setOffline(false);
  await expect(page.locator('.offline-badge')).toHaveCount(0);
});

test('offers a new version once it has downloaded, and switches on request', async ({ app, page }) => {
  // Serve a copy of the build, so a "deploy" can change it mid-test.
  const dir = mkdtempSync(path.join(tmpdir(), 'waymark-site-'));
  cpSync(path.join(import.meta.dirname, '..', 'dist-e2e'), dir, { recursive: true });
  const site = await serveFolder(dir);
  try {
    await app.open(`${site.url}/`);
    await app.import('skyline.gpx');
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    // Nothing to offer on the first visit.
    await expect(app.toasts().filter({ hasText: 'new version' })).toHaveCount(0);

    // Deploy: the same files under a new version id.
    const sw = path.join(dir, 'sw.js');
    writeFileSync(sw, readFileSync(sw, 'utf8').replace(/const VERSION = '\w+'/, "const VERSION = 'next-version'"));
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
    const offer = app.toasts().filter({ hasText: 'A new version of Waymark is ready' });
    await expect(offer).toBeVisible({ timeout: 15_000 });
    await Promise.all([page.waitForEvent('load'), offer.getByRole('button', { name: 'Reload' }).click()]);
    await app.ready();

    const version = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const ch = new MessageChannel();
          ch.port1.onmessage = (e) => resolve(e.data);
          navigator.serviceWorker.controller!.postMessage({ type: 'VERSION' }, [ch.port2]);
        }),
    );
    expect(version).toBe('next-version');
    expect(await page.evaluate(() => caches.keys())).toEqual(['waymark-app-next-version']);
    expect(await app.names()).toHaveLength(3);
  } finally {
    await site.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
