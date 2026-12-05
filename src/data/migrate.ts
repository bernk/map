import type { GeoPoint, MapObject, Segments } from '../model/types';
import { describePath, encodeSegments } from './pathData';
import { request, transactionDone } from './idb';

/**
 * The first version of the app kept the whole library as one JSON string in idb-keyval's database.
 * This copies it into the new database, once. The old copy is left in place as a backup.
 */
const V1_DB = 'keyval-store';
const V1_STORE = 'keyval';
const V1_KEY = 'waymark-objects';
const FLAG = 'migratedFromV1';

/** Version 1 shapes, as they were stored. */
type V1Base = { id: string; name: string; visible: boolean; color: string; createdAt: number; notes?: string; sourceFile?: string };
type V1Object =
  | (V1Base & GeoPoint & { type: 'waypoint' })
  | (V1Base & { type: 'track'; segments: Segments })
  | (V1Base & { type: 'route'; points: GeoPoint[] });

/** Reads the v1 library without creating the old database if it doesn't exist. */
export async function readV1(): Promise<V1Object[]> {
  const db = await new Promise<IDBDatabase | null>((resolve) => {
    let created = false;
    const r = indexedDB.open(V1_DB);
    r.onupgradeneeded = () => {
      // It didn't exist: cancel, so we don't leave an empty database behind.
      created = true;
      r.transaction?.abort();
    };
    r.onsuccess = () => resolve(created ? (r.result.close(), null) : r.result);
    r.onerror = () => resolve(null);
  });
  if (!db) return [];
  try {
    if (!db.objectStoreNames.contains(V1_STORE)) return [];
    const raw = await request(db.transaction(V1_STORE).objectStore(V1_STORE).get(V1_KEY));
    if (raw === undefined) return [];
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const objects = parsed?.state?.objects;
    return Array.isArray(objects) ? objects : [];
  } finally {
    db.close();
  }
}

export function convertV1(o: V1Object): { record: MapObject; segments?: Segments } {
  const base = {
    id: o.id,
    name: o.name,
    visible: o.visible ?? true,
    color: o.color,
    tags: [],
    createdAt: o.createdAt,
    updatedAt: o.createdAt,
    ...(o.notes !== undefined && { notes: o.notes }),
    ...(o.sourceFile !== undefined && { sourceFile: o.sourceFile }),
  };
  if (o.type === 'waypoint') {
    const p: GeoPoint = { lat: o.lat, lon: o.lon };
    if (o.ele !== undefined) p.ele = o.ele;
    if (o.time !== undefined) p.time = o.time;
    return { record: { ...base, ...p, type: 'waypoint' } };
  }
  const segments = o.type === 'track' ? o.segments : [o.points];
  return { record: { ...base, type: o.type, ...describePath(segments) }, segments };
}

export async function migrateFromV1(db: IDBDatabase): Promise<void> {
  const flagged = await request(db.transaction('meta').objectStore('meta').get(FLAG));
  if (flagged) return;

  let converted: ReturnType<typeof convertV1>[] = [];
  try {
    converted = (await readV1()).map(convertV1);
  } catch (err) {
    // Don't set the flag: try again next time rather than silently leave data behind.
    console.error('Could not read data from the previous version', err);
    return;
  }

  const tx = db.transaction(['objects', 'paths', 'meta'], 'readwrite');
  const done = transactionDone(tx);
  const meta = tx.objectStore('meta');
  // Check again inside the transaction, in case another tab migrated meanwhile.
  if (!(await request(meta.get(FLAG)))) {
    const os = tx.objectStore('objects'), ps = tx.objectStore('paths');
    // Never overwrite a record that already exists in the new database.
    const existing = new Set(await request(os.getAllKeys()));
    for (const { record, segments } of converted) {
      if (existing.has(record.id)) continue;
      if (segments) ps.put({ id: record.id, segments: encodeSegments(segments) });
      os.put(record);
    }
    meta.put({ at: Date.now(), count: converted.length }, FLAG);
    meta.delete('snapshot'); // objects changed: see the note on `counter` in db.ts
  }
  await done;
}
