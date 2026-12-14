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
 * - `tags`: tag records. Deleted tags stay with `deletedAt` set, like objects.
 * - `meta`: small key/value settings for the database itself (e.g. which migrations have run), plus:
 *   - `counter`: bumped in the same transaction as every write to `objects` or `tags`. **Anything that
 *     writes them must bump it** (or delete the snapshot).
 *   - `snapshot`: the whole live library in one record, with the counter it reflects. Reading one record
 *     is ~10× faster than reading thousands, so startup uses it when its counter is current, and reads the
 *     object records otherwise. It's rewritten when the app is idle or hidden.
 *
 * Writes are queued and committed together, a moment after they're made, in one transaction. Other tabs
 * are told which records changed so they can reload them.
 */
export const DB_NAME = 'waymark';
/**
 * 1: first layout. 2: same stores, but every write bumps `meta.counter` (the snapshot depends on it).
 * Opening a newer version makes tabs running older code close their connection (see onversionchange),
 * so they can't write without bumping the counter.
 */
const DB_VERSION = 2;

export type ObjectRecord = MapObject & { deletedAt?: number };
export type TagRecord = Tag & { deletedAt?: number };
interface Snapshot {
  counter: number;
  objects: MapObject[];
  tags: Tag[];
}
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
      // Version 2 adds no stores; there can't be a snapshot from version 1 to invalidate.
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('the database is in use by an older version of the app in another tab'));
  });
}

export type SaveStatus = { state: 'saved' } | { state: 'saving' } | { state: 'error'; error: Error };

export interface LibraryEvents {
  /** Another tab changed these records. */
  onRemoteChange?: (objects: ObjectRecord[], tags: TagRecord[]) => void;
  /** Save state changed (e.g. a write failed, or succeeded after failing). */
  onSaveStatus?: (status: SaveStatus) => void;
  /** A newer version of the app wants to upgrade the database; this tab has closed its connection. */
  onVersionChange?: () => void;
}

const RETRY_DELAYS = [500, 2000, 5000, 15000];

export class Library {
  private pendingObjects = new Map<string, ObjectRecord>();
  private pendingPaths = new Map<string, PathRecord>();
  private pendingTags = new Map<string, TagRecord>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private flushing: Promise<void> | null = null;
  private failures = 0;
  private channel: BroadcastChannel | null = null;
  private closed = false;
  /** The database's `counter` as of what this tab knows (its own writes and changes it has been told about). */
  private counter = 0;
  /** The counter of the snapshot in the database, as far as this tab knows. */
  private snapshotCounter = -1;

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

  /**
   * Everything except deleted objects, oldest first, plus tags. `fromSnapshot` says whether the fast path
   * was used (if not, the caller should save a snapshot once it can).
   */
  async load(): Promise<{ objects: MapObject[]; tags: Tag[]; fromSnapshot: boolean }> {
    const tx = this.db.transaction(['objects', 'tags', 'meta'], 'readonly');
    const meta = tx.objectStore('meta');
    const [counter, snapshot] = await Promise.all([
      request(meta.get('counter') as IDBRequest<number | undefined>),
      request(meta.get('snapshot') as IDBRequest<Snapshot | undefined>),
    ]);
    this.counter = counter ?? 0;
    this.snapshotCounter = snapshot?.counter ?? -1;
    if (snapshot && snapshot.counter === this.counter) {
      return { objects: snapshot.objects, tags: snapshot.tags, fromSnapshot: true };
    }
    const [records, tagRecords] = await Promise.all([
      request(tx.objectStore('objects').getAll() as IDBRequest<ObjectRecord[]>),
      request(tx.objectStore('tags').getAll() as IDBRequest<TagRecord[]>),
    ]);
    const objects = records.filter((r) => r.deletedAt === undefined).sort(byCreation);
    const tags = tagRecords.filter((r) => r.deletedAt === undefined).sort(byCreation);
    return { objects, tags, fromSnapshot: false };
  }

  /**
   * Saves the library as one record for fast startup. `objects` must be the full live library as this tab
   * has it; it's only saved if nothing has been written since that this tab doesn't know about.
   */
  async saveSnapshot(objects: MapObject[], tags: Tag[]): Promise<boolean> {
    if (this.closed || this.hasPendingWrites) return false;
    if (this.snapshotCounter === this.counter) return true; // already current
    const tx = this.db.transaction('meta', 'readwrite');
    const done = transactionDone(tx);
    const meta = tx.objectStore('meta');
    const counter = (await request(meta.get('counter') as IDBRequest<number | undefined>)) ?? 0;
    const ok = counter === this.counter;
    if (ok) meta.put({ counter, objects, tags } satisfies Snapshot, 'snapshot');
    await done;
    if (ok) this.snapshotCounter = counter;
    return ok;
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

  /** Several paths' points in one transaction (e.g. for an export); missing ones are left out. */
  async loadManyPoints(ids: string[]): Promise<Map<string, Segments>> {
    const ps = this.db.transaction('paths').objectStore('paths');
    const recs = await Promise.all(ids.map((id) => request(ps.get(id) as IDBRequest<PathRecord | undefined>)));
    const out = new Map<string, Segments>();
    for (const r of recs) if (r) out.set(r.id, decodeSegments(r.segments));
    return out;
  }

  /** Queue records (and, for new paths, their points) to be written. */
  write(objects: ObjectRecord[], paths: { id: string; segments: Segments }[] = [], tags: TagRecord[] = []) {
    for (const o of objects) this.pendingObjects.set(o.id, o);
    for (const p of paths) this.pendingPaths.set(p.id, { id: p.id, segments: encodeSegments(p.segments) });
    for (const t of tags) this.pendingTags.set(t.id, t);
    this.schedule(0);
  }

  private get pendingCount() {
    return this.pendingObjects.size + this.pendingPaths.size + this.pendingTags.size;
  }

  get hasPendingWrites() {
    return this.pendingCount > 0 || this.flushing !== null;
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
    if (this.closed || this.pendingCount === 0) return;

    const objects = [...this.pendingObjects.values()];
    const paths = [...this.pendingPaths.values()];
    const tags = [...this.pendingTags.values()];
    this.pendingObjects.clear();
    this.pendingPaths.clear();
    this.pendingTags.clear();
    this.events.onSaveStatus?.({ state: 'saving' });

    let counter = 0;
    this.flushing = (async () => {
      const tx = this.db.transaction(['objects', 'paths', 'tags', 'meta'], 'readwrite');
      const done = transactionDone(tx);
      const os = tx.objectStore('objects'), ps = tx.objectStore('paths'), meta = tx.objectStore('meta');
      // Points first: an object record is never committed without them (it's one transaction anyway).
      for (const p of paths) ps.put(p);
      for (const o of objects) os.put(o);
      const ts = tx.objectStore('tags');
      for (const t of tags) ts.put(t);
      counter = ((await request(meta.get('counter') as IDBRequest<number | undefined>)) ?? 0) + 1;
      meta.put(counter, 'counter');
      tx.commit?.();
      await done;
    })();

    try {
      await this.flushing;
      // If another tab wrote in between, our count is behind the database's, and no snapshot is saved
      // until we've caught up (see receive).
      if (counter === this.counter + 1) this.counter = counter;
      this.failures = 0;
      this.events.onSaveStatus?.({ state: 'saved' });
      this.channel?.postMessage({ ids: objects.map((o) => o.id), tagIds: tags.map((t) => t.id), counter });
    } catch (err) {
      // Put the failed records back, unless they've been superseded meanwhile, and try again later.
      for (const o of objects) if (!this.pendingObjects.has(o.id)) this.pendingObjects.set(o.id, o);
      for (const p of paths) if (!this.pendingPaths.has(p.id)) this.pendingPaths.set(p.id, p);
      for (const t of tags) if (!this.pendingTags.has(t.id)) this.pendingTags.set(t.id, t);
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

  private async receive(msg: { ids?: string[]; tagIds?: string[]; counter?: number }) {
    if (!(msg?.ids?.length || msg?.tagIds?.length) || this.closed) return;
    const tx = this.db.transaction(['objects', 'tags', 'meta']);
    const os = tx.objectStore('objects'), ts = tx.objectStore('tags');
    const [records, tagRecords, counter] = await Promise.all([
      Promise.all((msg.ids ?? []).map((id) => request(os.get(id) as IDBRequest<ObjectRecord | undefined>))),
      Promise.all((msg.tagIds ?? []).map((id) => request(ts.get(id) as IDBRequest<TagRecord | undefined>))),
      request(tx.objectStore('meta').get('counter') as IDBRequest<number | undefined>),
    ]);
    this.events.onRemoteChange?.(
      records.filter((r): r is ObjectRecord => r !== undefined),
      tagRecords.filter((r): r is TagRecord => r !== undefined),
    );
    // Caught up only if this message brings us to the database's current count.
    if (counter !== undefined && msg.counter === counter && !this.hasPendingWrites) this.counter = counter;
  }

  close() {
    this.closed = true;
    this.channel?.close();
    this.db.close();
  }
}
