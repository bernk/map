import { test, expect } from './fixtures';
import { generateLibrary, LIBRARY_10X } from './library';

/**
 * Measures the quality bar in docs/PLAN.md against the 10× library. Run with `npm run e2e:perf`.
 * Prints a table of results; each budget is checked with a soft assertion, so one miss doesn't hide the rest.
 */
test('quality bar on the 10× library', async ({ app, page }) => {
  await app.open();
  const generateMs = await generateLibrary(page);
  const results: { what: string; ms: number; budget?: number }[] = [{ what: `generate + store ${JSON.stringify(LIBRARY_10X)}`, ms: generateMs }];

  // Open the app with the library already stored: until the list shows and the map has drawn every path.
  await page.reload();
  const open = await page.evaluate(async () => {
    const w = window as unknown as { waymark: { useObjects: { getState(): { hydrated: boolean } } }; map?: import('maplibre-gl').Map };
    const until = async (ok: () => boolean) => { while (!ok()) await new Promise((r) => requestAnimationFrame(r)); return performance.now(); };
    const hydrated = await until(() => !!w.waymark?.useObjects.getState().hydrated && !!document.querySelector('.object-row'));
    await until(() => !!w.map?.getSource('tracks'));
    const drawn = await new Promise<number>((resolve) => {
      const check = () => (w.map!.isSourceLoaded('tracks') && w.map!.areTilesLoaded() ? resolve(performance.now()) : w.map!.once('idle', check));
      check();
    });
    return { hydrated, drawn };
  });
  results.push({ what: 'open: library loaded and listed', ms: open.hydrated, budget: 1500 });
  results.push({ what: 'open: every path drawn on the map', ms: open.drawn });

  // Select an item from the list.
  const select = await page.evaluate(async () => {
    const row = document.querySelectorAll<HTMLElement>('.object-row')[5];
    const t0 = performance.now();
    row.click();
    while (!document.querySelector('.detail-title')) await new Promise((r) => requestAnimationFrame(r));
    await new Promise((r) => requestAnimationFrame(r));
    return performance.now() - t0;
  });
  results.push({ what: 'select an item (detail shown)', ms: select, budget: 100 });

  // Hide and show it (detail view's button): UI and map.
  const toggle = await page.evaluate(async () => {
    const w = window as unknown as { map: import('maplibre-gl').Map };
    const btn = [...document.querySelectorAll<HTMLButtonElement>('.detail-actions button')].find((b) => /Hide|Show/.test(b.textContent!))!;
    const t0 = performance.now();
    btn.click();
    await new Promise((r) => requestAnimationFrame(r));
    const ui = performance.now() - t0;
    await new Promise((r) => w.map.once('idle', r));
    return { ui, map: performance.now() - t0 };
  });
  results.push({ what: 'hide one item: UI updated', ms: toggle.ui, budget: 100 });
  results.push({ what: 'hide one item: map updated', ms: toggle.map, budget: 100 });

  // Batch edit: hide 1,000 items in one step.
  const batch = await page.evaluate(async () => {
    const w = window as unknown as { waymark: { useObjects: { getState(): { objects: { id: string }[]; setVisible(ids: string[], v: boolean): void } } }; map: import('maplibre-gl').Map };
    const ids = w.waymark.useObjects.getState().objects.slice(0, 1000).map((o) => o.id);
    const t0 = performance.now();
    w.waymark.useObjects.getState().setVisible(ids, false);
    const sync = performance.now() - t0;
    await new Promise((r) => requestAnimationFrame(r));
    const ui = performance.now() - t0;
    await new Promise((r) => w.map.once('idle', r));
    return { sync, ui, map: performance.now() - t0 };
  });
  results.push({ what: 'batch: hide 1,000 items (edit applied)', ms: batch.sync, budget: 300 });
  results.push({ what: 'batch: hide 1,000 items (UI updated)', ms: batch.ui, budget: 300 });
  results.push({ what: 'batch: hide 1,000 items (map updated)', ms: batch.map });

  // Scrub the selected path's profile: frame times while the pointer sweeps across it.
  await app.backToList();
  await app.row('Track 2').first().click();
  await expect(app.chart()).toBeVisible();
  const box = (await app.chart().boundingBox())!;
  await page.evaluate(() => {
    const w = window as unknown as { frames: number[] };
    w.frames = [];
    let last = performance.now();
    const tick = (t: number) => { w.frames.push(t - last); last = t; if (w.frames.length < 400) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  for (let i = 0; i <= 120; i++) await page.mouse.move(box.x + (box.width * i) / 120, box.y + box.height / 2);
  const scrubFrames = await page.evaluate(() => (window as unknown as { frames: number[] }).frames.slice(5));
  results.push({ what: 'scrub: 95th percentile frame', ms: percentile(scrubFrames, 0.95), budget: 1000 / 50 });

  // Scroll the list.
  await app.backToList();
  const scrollFrames = await page.evaluate(async () => {
    const list = document.querySelector('.panel-scroll') as HTMLElement;
    const frames: number[] = [];
    let last = performance.now();
    for (let i = 0; i < 120; i++) {
      list.scrollTop += 120;
      const t = await new Promise<number>((r) => requestAnimationFrame(r));
      frames.push(t - last);
      last = t;
    }
    return frames.slice(2);
  });
  results.push({ what: 'list scroll: 95th percentile frame', ms: percentile(scrollFrames, 0.95), budget: 1000 / 50 });

  const table = results.map((r) => `${r.what.padEnd(50)} ${r.ms.toFixed(0).padStart(7)} ms${r.budget ? `   (budget ${r.budget.toFixed(0)} ms${r.ms <= r.budget ? '' : '  MISSED'})` : ''}`).join('\n');
  console.log(`\nQuality bar, 10× library\n${table}\n`);
  test.info().annotations.push({ type: 'results', description: table });
  for (const r of results) if (r.budget) expect.soft(r.ms, r.what).toBeLessThanOrEqual(r.budget);
});

function percentile(xs: number[], p: number) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
}
