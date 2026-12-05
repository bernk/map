import { byCreation, type MapObject, type Segments, type Tag } from '../model/types';
import { decodeSegments, encodeSegments, type EncodedSegment } from './pathData';
import { migrateFromV1 } from './migrate';
import { request, transactionDone } from './idb';

/**
 * The library's on-device database (IndexedDB).
 *
 * - `objects`: one record per waypoint, track or route, holding everything but a path's full points.
 *   Deleted objects stay as records with `deletedAt` set, so deletes can sync and be recovered.
 * - `paths`: each path's full points, encoded by column (see EncodedSegment). Loaded only when needed.
 * - `tags`: tag records.
 * - `meta`: small key/value settings for the database itself (e.g. which migrations have run).
 *
 * Writes are queued and committed together, a moment after they're made, in one transaction. Other tabs
 * are told which records changed so they can reload them.
 */
export const DB_NAME = 'waymark';
const DB_VERSION = 1;

export type ObjectRecord = MapObject & { deletedAt?: number };
interface PathRecord {
  id: string;
  segments: EncodedSegment[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = (e) => {
      const db = r.result;
      if (e.oldVersion < 1) {
        db.createObjectStore('objects', { keyPath: 'id' });
        db.createObjectStore('paths', { keyPath: 'id' });
        db.createObjectStore('tags', { keyPath: 'id' });
        db.createObjectStore('meta');
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('the database is in use by an older version of the app in another tab'));
  });
}

export type SaveStatus = { state: 'saved' } | { state: 'saving' } | { state: 'error'; error: Error };

export interface LibraryEvents {
  /** Another tab changed these records. */
  onRemoteChange?: (objects: ObjectRecord[]) => void;
  /** Save state changed (e.g. a write failed, or succeeded after failing). */
  onSaveStatus?: (status: SaveStatus) => void;
  /** A newer version of the app wants to upgrade the database; this tab has closed its connection. */
  onVersionChange?: () => void;
}

const RETRY_DELAYS = [500, 2000, 5000, 15000];

export class Library {
  private pendingObjects = new Map<string, ObjectRecord>();
  private pendingPaths = new Map<string, PathRecord>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private flushing: Promise<void> | null = null;
  private failures = 0;
  private channel: BroadcastChannel | null = null;
  private closed = false;

  private constructor(
    private db: IDBDatabase,
    private events: LibraryEvents,
  ) {
    db.onversionchange = () => {
      this.close();
      events.onVersionChange?.();
    };
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`${DB_NAME}-changes`);
      this.channel.onmessage = (e) => this.receive(e.data);
    }
  }

  static async open(events: LibraryEvents = {}): Promise<Library> {
    const db = await openDb();
    await migrateFromV1(db);
    return new Library(db, events);
  }

  /** Everything except deleted objects, oldest first, plus tags. */
  async load(): Promise<{ objects: MapObject[]; tags: Tag[] }> {
    const tx = this.db.transaction(['objects', 'tags'], 'readonly');
    const [records, tags] = await Promise.all([
      request(tx.objectStore('objects').getAll() as IDBRequest<ObjectRecord[]>),
      request(tx.objectStore('tags').getAll() as IDBRequest<Tag[]>),
    ]);
    const objects = records.filter((r) => r.deletedAt === undefined).sort(byCreation);
    return { objects, tags };
  }

  async loadDeleted(): Promise<ObjectRecord[]> {
    const all = await request(this.db.transaction('objects').objectStore('objects').getAll() as IDBRequest<ObjectRecord[]>);
    return all.filter((r) => r.deletedAt !== undefined);
  }

  /** A path's full points, or undefined if they're missing. */
  async loadPoints(id: string): Promise<Segments | undefined> {
    const rec = await request(this.db.transaction('paths').objectStore('paths').get(id) as IDBRequest<PathRecord | undefined>);
    return rec && decodeSegments(rec.segments);
  }

  /** Queue object records (and, for new paths, their points) to be written. */
  write(objects: ObjectRecord[], paths: { id: string; segments: Segments }[] = []) {
    for (const o of objects) this.pendingObjects.set(o.id, o);
    for (const p of paths) this.pendingPaths.set(p.id, { id: p.id, segments: encodeSegments(p.segments) });
    this.schedule(0);
  }

  get hasPendingWrites() {
    return this.pendingObjects.size > 0 || this.pendingPaths.size > 0 || this.flushing !== null;
  }

  /** Writes everything queued now. Resolves once it's committed (or rejects if the write failed). */
  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.flushing) {
      // Let the write in progress finish, then write whatever was queued meanwhile.
      await this.flushing.catch(() => {});
      return this.flush();
    }
    if (this.closed || (this.pendingObjects.size === 0 && this.pendingPaths.size === 0)) return;

    const objects = [...this.pendingObjects.values()];
    const paths = [...this.pendingPaths.values()];
    this.pendingObjects.clear();
    this.pendingPaths.clear();
    this.events.onSaveStatus?.({ state: 'saving' });

    this.flushing = (async () => {
      const tx = this.db.transaction(['objects', 'paths'], 'readwrite');
      const os = tx.objectStore('objects'), ps = tx.objectStore('paths');
      // Points first: an object record is never committed without them (it's one transaction anyway).
      for (const p of paths) ps.put(p);
      for (const o of objects) os.put(o);
      const done = transactionDone(tx);
      tx.commit?.();
      await done;
    })();

    try {
      await this.flushing;
      this.failures = 0;
      this.events.onSaveStatus?.({ state: 'saved' });
      this.channel?.postMessage({ ids: objects.map((o) => o.id) });
    } catch (err) {
      // Put the failed records back, unless they've been superseded meanwhile, and try again later.
      for (const o of objects) if (!this.pendingObjects.has(o.id)) this.pendingObjects.set(o.id, o);
      for (const p of paths) if (!this.pendingPaths.has(p.id)) this.pendingPaths.set(p.id, p);
      const error = err instanceof Error ? err : new Error(String(err));
      this.events.onSaveStatus?.({ state: 'error', error });
      this.schedule(RETRY_DELAYS[Math.min(this.failures++, RETRY_DELAYS.length - 1)]);
      throw error;
    } finally {
      this.flushing = null;
    }
  }

  private schedule(delay: number) {
    if (this.closed || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush().catch(() => {}); // reported through onSaveStatus
    }, delay);
  }

  private async receive(msg: { ids?: string[] }) {
    if (!msg?.ids?.length || this.closed) return;
    const os = this.db.transaction('objects').objectStore('objects');
    const records = await Promise.all(msg.ids.map((id) => request(os.get(id) as IDBRequest<ObjectRecord | undefined>)));
    this.events.onRemoteChange?.(records.filter((r): r is ObjectRecord => r !== undefined));
  }

  close() {
    this.closed = true;
    this.channel?.close();
    this.db.close();
  }
}
