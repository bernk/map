import { chromium } from '@playwright/test';
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, expect, App, BASEMAP_HOSTS } from './fixtures';

test('the library survives a reload', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx', 'skyline-route.gpx');
  await app.row('Skyline planned route').click();
  await page.locator('.name-input').fill('Renamed route');
  await page.locator('textarea').fill('Some notes');
  await app.flush();
  await page.reload();
  await app.ready();
  expect(await app.names()).toEqual(['Skyline Trail Loop', 'Panorama Point', 'Paradise trailhead', 'Renamed route']);
  await app.row('Renamed route').click();
  await expect(page.locator('textarea')).toHaveValue('Some notes');
  await expect(app.chart()).toBeVisible();
});

test('a deleted item stays deleted, and undoing the delete is kept too', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx');
  await app.backToList();
  await app.row('Panorama Point').click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await app.row('Paradise trailhead').click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(app.rows()).toHaveCount(2);
  await app.flush();
  await page.reload();
  await app.ready();
  expect(await app.names()).toEqual(['Skyline Trail Loop', 'Paradise trailhead']);
});

test('edits survive the browser being killed a moment later', async ({}, testInfo) => {
  test.skip(process.platform !== 'linux', 'kills the browser process with pkill');
  const dir = mkdtempSync(path.join(tmpdir(), 'waymark-crash-'));
  const launch = async () => {
    const ctx = await chromium.launchPersistentContext(dir, { baseURL: testInfo.project.use.baseURL, viewport: { width: 1280, height: 800 } });
    await ctx.route(BASEMAP_HOSTS, (r) => r.abort());
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    const app = new App(page);
    await app.open();
    return { ctx, page, app };
  };
  try {
    let { ctx, page, app } = await launch();
    await app.import('skyline.gpx');
    await page.locator('.name-input').fill('Edited just before the crash');
    await page.waitForTimeout(300);
    // SIGKILL: no unload events, no chance to flush.
    execSync(`pkill -9 -f "[u]ser-data-dir=${dir}" || true`);
    await ctx.close().catch(() => {});

    ({ ctx, page, app } = await launch());
    expect(await app.names()).toContain('Edited just before the crash');
    await ctx.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('other open tabs see edits', async ({ app, page, context }) => {
  await app.open();
  const other = new App(await context.newPage());
  await other.open();
  await app.import('skyline.gpx');
  await expect(other.rows()).toHaveCount(3);
  await page.locator('.name-input').fill('Renamed in the first tab');
  await expect(other.row('Renamed in the first tab')).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(other.rows()).toHaveCount(2);
});

test('carries over data saved by the first version of the app', async ({ app, page }) => {
  // Seed the first version's storage (idb-keyval's database) on the same origin, before the app runs.
  await page.goto('/favicon.svg');
  await page.evaluate(async () => {
    const objects = [
      { id: 't1', type: 'track', name: 'Old track', visible: true, color: '#e8590c', createdAt: 1000, sourceFile: 'old.gpx',
        segments: [[{ lat: 46.78, lon: -121.73, ele: 1650, time: 1.7e12 }, { lat: 46.79, lon: -121.73, ele: 1700, time: 1.7e12 + 600_000 }]] },
      { id: 'r1', type: 'route', name: 'Old route', visible: false, color: '#1c7ed6', createdAt: 2000,
        points: [{ lat: 46.78, lon: -121.73 }, { lat: 46.8, lon: -121.71 }] },
      { id: 'w1', type: 'waypoint', name: 'Old waypoint', visible: true, color: '#2f9e44', createdAt: 3000, notes: 'Kept', lat: 46.8, lon: -121.72 },
    ];
    await new Promise<void>((resolve, reject) => {
      const r = indexedDB.open('keyval-store');
      r.onupgradeneeded = () => r.result.createObjectStore('keyval');
      r.onsuccess = () => {
        const tx = r.result.transaction('keyval', 'readwrite');
        tx.objectStore('keyval').put(JSON.stringify({ state: { objects }, version: 1 }), 'waymark-objects');
        tx.oncomplete = () => (r.result.close(), resolve());
        tx.onerror = () => reject(tx.error);
      };
    });
  });
  await app.open();
  expect(await app.names()).toEqual(['Old track', 'Old route', 'Old waypoint']);
  await app.row('Old track').click();
  await expect(page.locator('.stat-grid')).toContainText('Elevation gain');
  await expect(page.locator('.track-detail')).toContainText('2 points');
  await app.backToList();
  await app.row('Old waypoint').click();
  await expect(page.locator('textarea')).toHaveValue('Kept');

  // It only happens once: a later delete isn't undone by migrating again.
  await page.getByRole('button', { name: 'Delete' }).click();
  await app.flush();
  await page.reload();
  await app.ready();
  expect(await app.names()).toEqual(['Old track', 'Old route']);
});
