import { test as base, expect, type Page } from '@playwright/test';
import path from 'node:path';

/** A plain 1×1 tile: base map servers aren't reachable from tests (and shouldn't be hammered by them). */
const TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
export const BASEMAP_HOSTS = /opentopomap\.org|arcgisonline\.com|tile\.openstreetmap\.org|nationalmap\.gov/;

export const fixture = (name: string) => path.join(import.meta.dirname, 'fixtures', name);

export const test = base.extend<{ app: App }>({
  context: async ({ context }, use) => {
    await context.route(BASEMAP_HOSTS, (r) => r.fulfill({ body: TILE, contentType: 'image/png' }));
    await use(context);
  },
  app: async ({ page }, use) => {
    const app = new App(page);
    await use(app);
    expect(app.errors, 'no errors in the page').toEqual([]);
  },
});
export { expect };

export class App {
  errors: string[] = [];
  constructor(readonly page: Page) {
    page.on('pageerror', (e) => this.errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(m.text())) this.errors.push(m.text());
    });
  }

  /** Opens the app and waits until the map and the library are ready. */
  async open(url = '/') {
    await this.page.goto(url);
    await this.ready();
  }

  async ready() {
    await this.page.waitForFunction(() => {
      const w = window as unknown as { waymark?: { useObjects: { getState(): { hydrated: boolean } } }; map?: { loaded(): boolean } };
      return w.waymark?.useObjects.getState().hydrated && document.querySelector('.coord-readout');
    });
  }

  /** Imports fixture files and waits for the import to finish. */
  async import(...files: string[]) {
    await this.page.setInputFiles('input[type=file]', files.map(fixture));
    await expect(this.toasts().filter({ hasText: /Imported|Can't import|nothing to import/ })).toBeVisible();
  }

  rows() {
    return this.page.locator('.object-row');
  }

  row(name: string) {
    return this.page.locator('.object-row', { hasText: name });
  }

  async backToList() {
    const back = this.page.locator('.detail-nav button');
    if (await back.isVisible()) await back.click();
  }

  /** Names of the objects in the library, in order. */
  names() {
    return this.page.evaluate(() =>
      (window as unknown as { waymark: { useObjects: { getState(): { objects: { name: string }[] } } } }).waymark.useObjects
        .getState()
        .objects.map((o) => o.name),
    );
  }

  /** Waits for queued writes to reach the database. */
  flush() {
    return this.page.evaluate(() => (window as unknown as { waymark: { flushWrites(): Promise<void> } }).waymark.flushWrites());
  }

  toasts() {
    return this.page.locator('.toast');
  }

  /** The toast containing this text. */
  toast(text: string | RegExp) {
    return this.page.locator('.toast', { hasText: text });
  }

  chart() {
    return this.page.locator('.ep-chart svg');
  }
}
