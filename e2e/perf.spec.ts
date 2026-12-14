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

  // Tags and the filter (Phase 1). "Tag 1" is the most used tag, on about a fifth of the library.
  type W = { waymark: { useFilter: { getState(): { setTag(id: string, s?: string): void; set(p: object): void; clear(): void } }; useObjects: { getState(): { tags: { id: string; name: string }[]; objects: { id: string }[]; editTags(ids: string[], e: object): void } }; useSelection: { getState(): { set(ids: string[]): void; clear(): void } } } };
  await interact('filter: hide the most used tag', () => {
    const w = (window as unknown as W).waymark;
    w.useFilter.getState().setTag(w.useObjects.getState().tags.find((t) => t.name === 'Tag 1')!.id, 'hidden');
  });
  await interact('filter: show only one tag', () => {
    const w = (window as unknown as W).waymark;
    w.useFilter.getState().clear();
    w.useFilter.getState().setTag(w.useObjects.getState().tags.find((t) => t.name === 'Tag 5')!.id, 'shown');
  });
  await interact('filter: hide all waypoints', () => (window as unknown as W).waymark.useFilter.getState().set({ hiddenTypes: ['waypoint'] }));
  await interact('filter: reset', () => (window as unknown as W).waymark.useFilter.getState().clear());
  {
    // Budgeted at 300 ms (docs/PLAN.md): a batch edit of 1,000 items.
    const { work } = await measure(page, () => {
      const s = (window as unknown as W).waymark.useObjects.getState();
      s.editTags(s.objects.slice(0, 1000).map((o) => o.id), { addNames: ['Batch tag'] });
    });
    report('batch: tag 1,000 items: work', work, 300);
  }
  await interact('batch: select 1,000 items (highlighted on the map)', () => {
    const w = (window as unknown as W).waymark;
    w.useSelection.getState().set(w.useObjects.getState().objects.slice(2000, 3000).map((o) => o.id));
  });
  await interact('batch: select everything', () => {
    const w = (window as unknown as W).waymark;
    w.useSelection.getState().set(w.useObjects.getState().objects.map((o) => o.id));
  });
  await interact('batch: select none', () => (window as unknown as W).waymark.useSelection.getState().clear());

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

  // Import 300 GPX files (docs/PLAN.md: under 15 s, with the page staying responsive). Generated in the
  // page: tracks of 600–3,000 points, as from a GPS app.
  await app.backToList();
  const imp = await page.evaluate(async () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const files: File[] = [];
    for (let f = 0; f < 300; f++) {
      const n = 600 + Math.floor(rnd() * 2400);
      let lat = 47 + rnd(), lon = -122 + rnd(), ele = 500 + rnd() * 1000, t = Date.UTC(2020, 0, 1) + f * 86_400_000;
      const pts: string[] = [];
      for (let i = 0; i < n; i++) {
        lat += (rnd() - 0.5) * 1e-4;
        lon += (rnd() - 0.5) * 1e-4;
        ele += (rnd() - 0.5) * 2;
        t += 5000;
        pts.push(`<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${ele.toFixed(1)}</ele><time>${new Date(t).toISOString()}</time></trkpt>`);
      }
      const gpx = `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Imported ${f}</name><trkseg>${pts.join('')}</trkseg></trk></gpx>`;
      files.push(new File([gpx], `imported-${f}.gpx`));
    }
    // Let the task that generated the files end first, or it would count as a long task of the import.
    await new Promise((r) => setTimeout(r, 100));
    const tasks: number[] = [];
    const obs = new PerformanceObserver((list) => list.getEntries().forEach((e) => tasks.push(e.duration)));
    obs.observe({ type: 'longtask' });
    const t0 = performance.now();
    const added = await (window as unknown as { waymark: { importFiles(f: File[]): Promise<unknown[]> } }).waymark.importFiles(files);
    const total = performance.now() - t0;
    await new Promise((r) => setTimeout(r, 300));
    obs.disconnect();
    return { total, added: added.length, longest: Math.max(0, ...tasks) };
  });
  expect(imp.added).toBe(300);
  report('import 300 GPX files', imp.total, 15_000);
  report('import 300 GPX files: longest task', imp.longest);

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
