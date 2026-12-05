/// <reference lib="webworker" />
/**
 * Turns compact object geometry into GeoJSON text, off the main thread. The map's own worker then loads
 * it from a URL, so a large library never has to be copied into the map coordinate by coordinate on the
 * main thread (which takes seconds for thousands of paths).
 */
import type { BuildRequest } from './objectSource';

const round = (x: number) => Math.round(x * 1e6) / 1e6; // ~0.1 m: plenty for drawing

function lineText(flat: Float64Array): string {
  const parts = new Array<string>(flat.length / 2);
  for (let i = 0; i < parts.length; i++) parts[i] = `[${round(flat[i * 2])},${round(flat[i * 2 + 1])}]`;
  return `[${parts.join(',')}]`;
}

self.onmessage = (e: MessageEvent<BuildRequest>) => {
  const { id, items } = e.data;
  const features = items.map((it) => {
    const geometry = Array.isArray(it.geometry)
      ? `{"type":"MultiLineString","coordinates":[${(it.geometry as Float64Array[]).map(lineText).join(',')}]}`
      : `{"type":"Point","coordinates":[${round((it.geometry as Float64Array)[0])},${round((it.geometry as Float64Array)[1])}]}`;
    return `{"type":"Feature","id":${JSON.stringify(it.id)},"properties":${JSON.stringify(it.props)},"geometry":${geometry}}`;
  });
  const bytes = new TextEncoder().encode(`{"type":"FeatureCollection","features":[${features.join(',')}]}`);
  (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id, bytes }, [bytes.buffer]);
};
