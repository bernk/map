import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { generateLibrary, LIBRARY_10X } from './library';

/**
 * Measures the quality bar in docs/PLAN.md against the 10× library. Run with `npm run e2e:perf`.
 *
 * Each interaction reports two numbers:
 * - **work**: the app's own main-thread time for it (handler, React render and effects, queuing map
 *   updates), measured until React has finished. Budgeted: this is what makes an interaction feel
 *   instant or not.
 * - **worst frame** in the 1.5 s after it. Reported only: test machines have no GPU, so the map is drawn
 *   by a software renderer and frames take far longer than on a phone or laptop.
 *
 * Results print as they're measured; budgets are soft assertions so one miss doesn't hide the rest.
 */
test('quality bar on the 10× library', async ({ app, page }) => {
  const results: string[] = [];
  const report = (what: string, ms: number, budget?: number) => {
    const line = `${what.padEnd(46)} ${ms.toFixed(1).padStart(8)} ms${budget ? `   budget ${budget.toFixed(0)} ms${ms <= budget ? '' : '  MISSED'}` : ''}`;
    results.push(line);
    console.log(line);
    if (budget) expect.soft(ms, what).toBeLessThanOrEqual(budget);
  };

  await app.open();
  const t0 = Date.now();
  await generateLibrary(page);
  report(`generate and store ${LIBRARY_10X.tracks} tracks, ${LIBRARY_10X.routes} routes, ${LIBRARY_10X.waypoints} waypoints`, Date.now() - t0);

  // Open the app with the library already stored.
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.object-row'), null, { timeout: 60_000 });
  const listed = await page.evaluate(() => performance.now());
  report('open: library loaded and listed', listed, 1500);
  await page.waitForFunction(
    () => {
      const map = (window as unknown as { map?: import('maplibre-gl').Map }).map;
      return !!map?.getSource('tracks') && map.isSourceLoaded('tracks') && map.areTilesLoaded();
    },
    null,
    { timeout: 120_000, polling: 100 },
  );
  report('open: every path drawn on the map (software GL)', await page.evaluate(() => performance.now()));

  const interact = async (what: string, action: () => void) => {
    const { work, worst } = await measure(page, action);
    report(`${what}: work`, work, 100);
    report(`${what}: worst frame (software GL)`, worst);
  };
  await interact('select an item from the list', () =>
    document.querySelectorAll<HTMLElement>('.object-row .object-main')[5].click(),
  );
  await interact('hide it', () =>
    [...document.querySelectorAll<HTMLButtonElement>('.detail-actions button')].find((b) => /Hide/.test(b.textContent!))!.click(),
  );
  await interact('show it', () =>
    [...document.querySelectorAll<HTMLButtonElement>('.detail-actions button')].find((b) => /Show/.test(b.textContent!))!.click(),
  );
  await interact('back to the list', () => document.querySelector<HTMLElement>('.detail-nav button')!.click());
  await interact('batch: hide 1,000 items', () => {
    const s = (window as unknown as { waymark: { useObjects: { getState(): { objects: { id: string }[]; setVisible(ids: string[], v: boolean): void } } } }).waymark.useObjects.getState();
    s.setVisible(s.objects.slice(-1000).map((o) => o.id), false);
  });
  await interact('batch: undo', () => (window as unknown as { waymark: { history: { undo(): void } } }).waymark.history.undo());
  await interact('search the list', () => {
    const input = document.querySelector<HTMLInputElement>('.search input')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Track 29');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  // Scroll the list: frame times as it scrolls.
  await page.locator('.search input').fill('');
  const scroll = await page.evaluate(async () => {
    const list = document.querySelector('.panel-scroll') as HTMLElement;
    const frames: number[] = [];
    let last = performance.now();
    for (let i = 0; i < 90; i++) {
      list.scrollTop += 150;
      const t = await new Promise<number>((r) => requestAnimationFrame(r));
      frames.push(t - last);
      last = t;
    }
    return frames.slice(2).sort((a, b) => a - b)[Math.floor(0.95 * 88)];
  });
  report('list scroll: 95th percentile frame', scroll, 1000 / 30);

  // Scrub a long track's profile: the app's work per pointer move.
  const longest = await page.evaluate(() => {
    const s = (window as unknown as { waymark: { useObjects: { getState(): { objects: { name: string; type: string; summary?: { pointCount: number } }[] } } } }).waymark.useObjects.getState();
    return s.objects.filter((o) => o.type === 'track').sort((a, b) => b.summary!.pointCount - a.summary!.pointCount)[0];
  });
  await page.locator('.search input').fill(longest.name);
  await app.row(longest.name).first().click();
  await expect(app.chart()).toBeVisible();
  const box = (await app.chart().boundingBox())!;
  const scrub = await page.evaluate(async (box) => {
    const svg = document.querySelector('.ep-chart svg')!;
    const times: number[] = [];
    for (let i = 0; i <= 60; i++) {
      const x = box.x + (box.width * i) / 60, y = box.y + box.height / 2;
      const t0 = performance.now();
      svg.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, pointerType: 'mouse' }));
      // React renders the move in a microtask it has already queued; these run after it.
      for (let k = 0; k < 3; k++) await Promise.resolve();
      times.push(performance.now() - t0);
      await new Promise((r) => setTimeout(r, 16));
    }
    return times.sort((a, b) => a - b)[Math.floor(0.95 * times.length)];
  }, box);
  report(`scrub a ${longest.summary!.pointCount.toLocaleString()}-point track: work per move (p95)`, scrub, 1000 / 60);

  test.info().annotations.push({ type: 'results', description: results.join('\n') });
  console.log(`\nQuality bar, 10× library\n${results.join('\n')}\n`);
});

/** Runs an action in the page: its synchronous main-thread time, and the worst frame in the next 1.5 s. */
function measure(page: Page, action: () => void) {
  return page.evaluate(async (src) => {
    const fn = new Function(`return (${src})`)() as () => void;
    const frames: number[] = [];
    let last = performance.now(), on = true;
    const tick = (t: number) => {
      frames.push(t - last);
      last = t;
      if (on) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const t0 = performance.now();
    fn();
    // Include the render and effects React runs in microtasks right after the event. (Waiting for a later
    // task instead would also count any map frame drawn meanwhile, which software GL makes very slow.)
    for (let k = 0; k < 3; k++) await Promise.resolve();
    const work = performance.now() - t0;
    await new Promise((r) => setTimeout(r, 1500));
    on = false;
    return { work, worst: Math.max(0, ...frames) };
  }, action.toString());
}
