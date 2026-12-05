import { DEM_TILES } from './basemaps';

/**
 * Samples elevation from Terrarium DEM tiles, independent of what the map is rendering.
 * Used for the cursor readout and to fill in paths that lack elevation data.
 */
const cache = new Map<string, Promise<ImageData | null>>();

function loadTile(z: number, x: number, y: number): Promise<ImageData | null> {
  const key = `${z}/${x}/${y}`;
  let p = cache.get(key);
  if (!p) {
    const url = DEM_TILES.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
    p = fetch(url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.statusText))))
      .then((b) => createImageBitmap(b))
      .then((bmp) => {
        const canvas = new OffscreenCanvas(bmp.width, bmp.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(bmp, 0, 0);
        return ctx.getImageData(0, 0, bmp.width, bmp.height);
      })
      .catch(() => {
        cache.delete(key); // allow retry later
        return null;
      });
    cache.set(key, p);
    if (cache.size > 256) cache.delete(cache.keys().next().value!);
  }
  return p;
}

/**
 * Elevation in meters at a point, or null if unavailable. Higher zooms are more detailed
 * (z12 ≈ 25–38 m pixels, z14 ≈ 6–10 m) but need more tiles for the same area.
 */
export async function elevationAt(lat: number, lon: number, z = 12): Promise<number | null> {
  const n = 2 ** z;
  const fx = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const fy = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const tx = Math.floor(fx), ty = Math.floor(fy);
  if (ty < 0 || ty >= n) return null;
  const img = await loadTile(z, ((tx % n) + n) % n, ty);
  if (!img) return null;
  const px = Math.min(img.width - 1, Math.floor((fx - tx) * img.width));
  const py = Math.min(img.height - 1, Math.floor((fy - ty) * img.height));
  const i = (py * img.width + px) * 4;
  return img.data[i] * 256 + img.data[i + 1] + img.data[i + 2] / 256 - 32768;
}
