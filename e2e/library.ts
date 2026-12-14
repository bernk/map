/**
 * The 10× test library from docs/PLAN.md: 15,000 waypoints, 3,000 tracks and 800 routes, ten times the
 * owner's library. Generated in the page and added through the app's own import path (addObjects), in
 * batches, so records, summaries and previews are exactly what real imports produce.
 *
 * Deterministic (seeded), spread over a ~300 km region so a regional view shows a lot at once. Tracks are
 * random walks with GPS-like noise, a point every ~5 s / ~5 m, 300–6,000 points each (about 5 million in all).
 *
 * 40 tags, used unevenly as real tags are (a few on thousands of items, most on a few hundred): each item
 * gets up to three, and about a fifth get none.
 */
export const TAG_COUNT = 40;
export const LIBRARY_10X = { waypoints: 15_000, tracks: 3_000, routes: 800 };

export async function generateLibrary(
  page: import('@playwright/test').Page,
  counts: { waypoints: number; tracks: number; routes: number } = LIBRARY_10X,
) {
  return page.evaluate(async (counts) => {
    type P = { lat: number; lon: number; ele?: number; time?: number };
    const w = window as unknown as {
      waymark: { useObjects: { getState(): { addObjects(o: unknown[], label?: string): unknown[]; createTag(name: string): { id: string } } }; flushWrites(): Promise<void> };
    };
    let seed = 42;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const region = { lat: 47.5, lon: -121.5, dLat: 1.4, dLon: 2.0 };
    const start = () => ({ lat: region.lat + (rnd() - 0.5) * region.dLat, lon: region.lon + (rnd() - 0.5) * region.dLon });

    function walk(n: number, opts: { timed: boolean; ele: boolean; step: number; noise: number }): P[] {
      const pts: P[] = [];
      let { lat, lon } = start();
      let heading = rnd() * 2 * Math.PI, ele = 300 + rnd() * 1500, slope = 0;
      let t = Date.UTC(2015, 0, 1) + Math.floor(rnd() * 10 * 365) * 86_400_000 + 8 * 3_600_000;
      const kLon = 1 / (111_320 * Math.cos((lat * Math.PI) / 180)), kLat = 1 / 110_540;
      for (let i = 0; i < n; i++) {
        heading += gauss() * 0.25;
        slope = Math.max(-0.25, Math.min(0.25, slope + gauss() * 0.02));
        const step = opts.step * (0.6 + rnd() * 0.8);
        lat += Math.cos(heading) * step * kLat;
        lon += Math.sin(heading) * step * kLon;
        ele += slope * step;
        t += 5000;
        const p: P = { lat: lat + gauss() * opts.noise * kLat, lon: lon + gauss() * opts.noise * kLon };
        if (opts.ele) p.ele = Math.round((ele + gauss() * 2) * 10) / 10;
        if (opts.timed) p.time = t;
        pts.push(p);
      }
      return pts;
    }

    const t0 = performance.now();
    const tagIds = Array.from({ length: 40 }, (_, i) => w.waymark.useObjects.getState().createTag(`Tag ${i + 1}`).id);
    const tags = () => {
      const n = rnd() < 0.2 ? 0 : 1 + Math.floor(rnd() * 3);
      // Skewed: low-numbered tags are much more common.
      return [...new Set(Array.from({ length: n }, () => tagIds[Math.floor(tagIds.length * rnd() ** 2.5)]))];
    };
    const BATCH = 100;
    for (let i = 0; i < counts.tracks; i += BATCH) {
      const batch = [];
      for (let j = i; j < Math.min(counts.tracks, i + BATCH); j++) {
        // Skewed sizes: mostly 600–2,500 points, some long days up to 6,000.
        const n = Math.round(300 + 5700 * rnd() ** 2.2);
        const pts = walk(n, { timed: true, ele: true, step: 5, noise: 3 });
        const segments = rnd() < 0.1 ? [pts.slice(0, n >> 1), pts.slice(n >> 1)] : [pts];
        batch.push({ type: 'track', name: `Track ${j + 1}`, segments, sourceFile: `track-${j + 1}.gpx`, tags: tags() });
      }
      w.waymark.useObjects.getState().addObjects(batch);
      await w.waymark.flushWrites();
    }
    const routes = [];
    for (let j = 0; j < counts.routes; j++) {
      routes.push({ type: 'route', name: `Route ${j + 1}`, tags: tags(), segments: [walk(30 + Math.floor(rnd() * 270), { timed: false, ele: false, step: 60, noise: 0 })] });
    }
    w.waymark.useObjects.getState().addObjects(routes);
    const waypoints = [];
    for (let j = 0; j < counts.waypoints; j++) waypoints.push({ type: 'waypoint', name: `Waypoint ${j + 1}`, ...start(), ele: Math.round(rnd() * 2500), tags: tags() });
    w.waymark.useObjects.getState().addObjects(waypoints);
    await w.waymark.flushWrites();
    return Math.round(performance.now() - t0);
  }, counts);
}
