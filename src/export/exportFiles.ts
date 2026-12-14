import { cachedPoints } from '../data/points';
import { getLibrary, openLibrary, useObjects } from '../model/store';
import { isPath, type MapObject, type Segments } from '../model/types';
import { toast } from '../ui/toasts';
import { gzip, makeBackup } from './backup';
import { toGeoJson, toGpx, type WithPoints } from './writers';

export type ExportFormat = 'gpx' | 'geojson';

const today = () => new Date().toISOString().slice(0, 10);
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'export';

/** Saves a file through the browser's download. */
export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Full points for the paths among `objs`, from the cache or the database. */
async function withPoints(objs: MapObject[]): Promise<WithPoints[]> {
  const missing = objs.filter((o) => isPath(o) && !cachedPoints(o.id)).map((o) => o.id);
  let loaded = new Map<string, Segments>();
  if (missing.length) {
    await openLibrary();
    loaded = (await getLibrary()?.loadManyPoints(missing)) ?? loaded;
  }
  return objs.map((obj) => ({ obj, segments: isPath(obj) ? (cachedPoints(obj.id) ?? loaded.get(obj.id)) : undefined }));
}

export async function exportObjects(objs: MapObject[], format: ExportFormat, title?: string) {
  if (objs.length === 0) return;
  const name = title ?? (objs.length === 1 ? objs[0].name : `Waymark ${objs.length} items ${today()}`);
  try {
    const items = await withPoints(objs);
    const missing = items.filter((i) => isPath(i.obj) && !i.segments).length;
    const tags = useObjects.getState().tags;
    const text = format === 'gpx' ? toGpx(items, tags, name) : toGeoJson(items, tags);
    const type = format === 'gpx' ? 'application/gpx+xml' : 'application/geo+json';
    download(`${safeName(name)}.${format}`, new Blob([text], { type }));
    if (missing) toast(`${missing} path${missing === 1 ? "'s" : "s'"} points couldn't be found and were left out`, 'warn', 8000);
  } catch (err) {
    console.error(err);
    toast(`Export failed: ${err instanceof Error ? err.message : String(err)}`, 'error', 8000);
  }
}

/** Downloads a complete backup of the library (see backup.ts). */
export async function downloadBackup() {
  const { objects, tags } = useObjects.getState();
  try {
    const items = await withPoints(objects);
    const points = new Map(items.filter((i) => i.segments).map((i) => [i.obj.id, i.segments!]));
    const blob = await gzip(JSON.stringify(makeBackup(objects, tags, points)));
    download(`waymark-backup-${today()}.json.gz`, blob);
    toast(`Backed up ${objects.length.toLocaleString()} items`, 'success');
  } catch (err) {
    console.error(err);
    toast(`Backup failed: ${err instanceof Error ? err.message : String(err)}`, 'error', 8000);
  }
}
