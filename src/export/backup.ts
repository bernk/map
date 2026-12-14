import type { MapObject, Segments, Tag } from '../model/types';
import { isPath } from '../model/types';

/**
 * A complete backup of the library: every live object and tag with all its fields (ids included, so
 * restoring onto a device that already has some of them doesn't duplicate anything), and every path's
 * points. JSON, gzipped. Summaries and previews aren't stored; they're recomputed from the points.
 */
export const BACKUP_FORMAT = 'waymark-backup';
export const BACKUP_VERSION = 1;

type StoredObject = Omit<MapObject, 'summary' | 'preview'> & { summary?: never; preview?: never };
/** Points by column; null where a point has no elevation or time. */
interface StoredPath {
  lat: number[];
  lon: number[];
  ele?: (number | null)[];
  time?: (number | null)[];
}

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  tags: Tag[];
  objects: StoredObject[];
  /** Each path's segments, by object id. */
  paths: Record<string, StoredPath[]>;
}

export interface RestoredLibrary {
  tags: Tag[];
  objects: (Omit<MapObject, 'summary' | 'preview'> & { segments?: Segments })[];
  exportedAt: string;
}

function storePath(segments: Segments): StoredPath[] {
  return segments.map((seg) => {
    const out: StoredPath = { lat: seg.map((p) => p.lat), lon: seg.map((p) => p.lon) };
    if (seg.some((p) => p.ele !== undefined)) out.ele = seg.map((p) => p.ele ?? null);
    if (seg.some((p) => p.time !== undefined)) out.time = seg.map((p) => p.time ?? null);
    return out;
  });
}

function readPath(stored: StoredPath[]): Segments {
  return stored.map((s) =>
    s.lat.map((lat, i) => {
      const p: Segments[number][number] = { lat, lon: s.lon[i] };
      const ele = s.ele?.[i], time = s.time?.[i];
      if (ele !== null && ele !== undefined) p.ele = ele;
      if (time !== null && time !== undefined) p.time = time;
      return p;
    }),
  );
}

export function makeBackup(objects: MapObject[], tags: Tag[], points: Map<string, Segments>): Backup {
  const paths: Backup['paths'] = {};
  const stored = objects.map((o) => {
    if (!isPath(o)) return o as StoredObject;
    const segs = points.get(o.id);
    if (segs) paths[o.id] = storePath(segs);
    const { summary: _s, preview: _p, ...rest } = o;
    return rest as StoredObject;
  });
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), tags, objects: stored, paths };
}

export async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).blob();
}

export async function gunzip(blob: Blob): Promise<string> {
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

/** Reads a backup's JSON. Throws if it isn't one, or is from a newer version of the app. */
export function readBackup(json: string): RestoredLibrary {
  let data: Backup;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("this backup file is damaged (it isn't valid JSON)");
  }
  if (data?.format !== BACKUP_FORMAT) throw new Error("this isn't a Waymark backup");
  if (data.version > BACKUP_VERSION) throw new Error('this backup is from a newer version of the app; reload to update, then try again');
  const objects = data.objects.map((o) => {
    if (o.type === 'waypoint') return o;
    const stored = data.paths[o.id];
    return { ...o, segments: stored ? readPath(stored) : undefined };
  });
  return { tags: data.tags ?? [], objects: objects as RestoredLibrary['objects'], exportedAt: data.exportedAt };
}

export const isBackupName = (name: string) => /\.waymark(\.json)?(\.gz)?$/i.test(name) || /^waymark-backup.*\.json(\.gz)?$/i.test(name);
