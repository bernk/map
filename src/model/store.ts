import { create } from 'zustand';
import { Library, type ObjectRecord, type SaveStatus } from '../data/db';
import { describePath } from '../data/pathData';
import { rememberPoints } from '../data/points';
import { createHistory, type Change, type Entry } from './history';
import { newId } from './id';
import { PALETTE, byCreation, type MapObject, type NewMapObject, type Segments, type Tag } from './types';

/**
 * The library in memory. All edits go through the actions below, which update this state immediately,
 * queue the changed records to be written to the device's database, and record an undo step.
 */
interface ObjectState {
  objects: MapObject[];
  tags: Tag[];
  selectedId: string | null;
  /** The library has been loaded from the database (or failed to). */
  hydrated: boolean;
  /** Set when the database can't be used: edits still work, but won't be kept. */
  storageError: string | null;
  saveStatus: SaveStatus;

  select: (id: string | null) => void;
  addObjects: (objs: NewMapObject[], label?: string) => MapObject[];
  updateObject: (id: string, patch: ObjectPatch, opts?: EditOptions) => void;
  updateObjects: (ids: string[], patch: ObjectPatch, opts?: EditOptions) => void;
  /** Deletes objects; returns the undo step, e.g. for an Undo button. */
  removeObjects: (ids: string[]) => Entry<MapObject> | undefined;
  setVisible: (ids: string | string[], visible: boolean) => void;
}

/** Editable fields; identity, type, geometry and timestamps aren't. */
export type ObjectPatch = Partial<Pick<MapObject, 'name' | 'notes' | 'color' | 'visible' | 'tags'>>;
export interface EditOptions {
  /** Undo label; defaults to one describing the fields changed. */
  label?: string;
  /** Merge with the previous undo step if it had the same key (e.g. typing in a field). */
  coalesce?: string;
}

let library: Library | null = null;
/** Records written before the database opened, written once it does. */
const early: { objects: ObjectRecord[]; paths: { id: string; segments: Segments }[] }[] = [];

function persist(objects: ObjectRecord[], paths: { id: string; segments: Segments }[] = []) {
  if (library) library.write(objects, paths);
  else early.push({ objects, paths });
}

/** Makes changes take effect: in memory now, in the database a moment later. Deletes are recorded, not erased. */
function apply(changes: Change<MapObject>[]): MapObject[] {
  const now = Date.now();
  const updated = new Map<string, MapObject>();
  const removed = new Set<string>();
  const records: ObjectRecord[] = [];
  for (const c of changes) {
    if (c.after) {
      const obj = { ...c.after, updatedAt: now } as MapObject;
      updated.set(c.id, obj);
      removed.delete(c.id);
      records.push(obj);
    } else if (c.before) {
      updated.delete(c.id);
      removed.add(c.id);
      records.push({ ...c.before, updatedAt: now, deletedAt: now });
    }
  }
  useObjects.setState((s) => {
    const seen = new Set<string>();
    let added = false;
    const objects: MapObject[] = [];
    for (const o of s.objects) {
      if (removed.has(o.id)) continue;
      seen.add(o.id);
      objects.push(updated.get(o.id) ?? o);
    }
    for (const [id, o] of updated)
      if (!seen.has(id)) {
        objects.push(o);
        added = true;
      }
    if (added) objects.sort(byCreation);
    return { objects, selectedId: s.selectedId && removed.has(s.selectedId) ? null : s.selectedId };
  });
  persist(records);
  return [...updated.values()];
}

export const history = createHistory<MapObject>((changes) => void apply(changes));
export const useHistory = history.useHistory;

const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const itemsLabel = (objs: MapObject[]) => (objs.length === 1 ? `“${objs[0].name}”` : plural(objs.length, 'item'));

function patchLabel(patch: ObjectPatch, objs: MapObject[]): string {
  const keys = Object.keys(patch);
  if (keys.length === 1 && keys[0] === 'visible') return `${patch.visible ? 'Show' : 'Hide'} ${itemsLabel(objs)}`;
  if (keys.length === 1 && keys[0] === 'name') return 'Rename';
  if (keys.length === 1 && keys[0] === 'notes') return 'Edit notes';
  if (keys.length === 1 && keys[0] === 'color') return `Change color of ${itemsLabel(objs)}`;
  return `Edit ${itemsLabel(objs)}`;
}

export const useObjects = create<ObjectState>()((set, get) => ({
  objects: [],
  tags: [],
  selectedId: null,
  hydrated: false,
  storageError: null,
  saveStatus: { state: 'saved' },

  select: (id) => set({ selectedId: id }),

  addObjects: (inputs, label) => {
    const now = Date.now();
    const existing = get().objects.length;
    const paths: { id: string; segments: Segments }[] = [];
    const created = inputs.map((input, i) => {
      const id = newId();
      // Distinct times keep the batch in order (the list is ordered by creation).
      const createdAt = now + i;
      const base = { visible: true, color: PALETTE[(existing + i) % PALETTE.length], tags: [] as string[] };
      if (input.type === 'waypoint') return { ...base, ...input, id, createdAt, updatedAt: createdAt } as MapObject;
      const { segments, ...rest } = input;
      paths.push({ id, segments });
      rememberPoints(id, segments);
      return { ...base, ...rest, ...describePath(segments), id, createdAt, updatedAt: createdAt } as MapObject;
    });
    // Points first, in the same write as the records.
    persist([], paths);
    const added = apply(created.map((o) => ({ id: o.id, before: null, after: o })));
    history.record(label ?? `Import ${itemsLabel(created)}`, created.map((o) => ({ id: o.id, before: null, after: o })));
    requestPersistentStorage();
    return added;
  },

  updateObject: (id, patch, opts) => get().updateObjects([id], patch, opts),

  updateObjects: (ids, patch, opts = {}) => {
    const want = new Set(ids);
    const changes: Change<MapObject>[] = [];
    for (const o of get().objects) {
      if (!want.has(o.id)) continue;
      const changed = (Object.keys(patch) as (keyof ObjectPatch)[]).some((k) => o[k] !== patch[k]);
      if (changed) changes.push({ id: o.id, before: o, after: { ...o, ...patch } as MapObject });
    }
    if (changes.length === 0) return;
    const after = apply(changes);
    const byId = new Map(after.map((o) => [o.id, o]));
    history.record(
      opts.label ?? patchLabel(patch, changes.map((c) => c.before!)),
      changes.map((c) => ({ ...c, after: byId.get(c.id)! })),
      opts.coalesce,
    );
  },

  removeObjects: (ids) => {
    const want = new Set(ids);
    const doomed = get().objects.filter((o) => want.has(o.id));
    if (doomed.length === 0) return;
    const changes = doomed.map((o) => ({ id: o.id, before: o, after: null }));
    apply(changes);
    return history.record(`Delete ${itemsLabel(doomed)}`, changes);
  },

  setVisible: (ids, visible) => get().updateObjects(Array.isArray(ids) ? ids : [ids], { visible }),
}));

export const selectSelected = (s: ObjectState) =>
  s.selectedId ? (s.objects.find((o) => o.id === s.selectedId) ?? null) : null;

let persistRequested = false;
/** Ask the browser not to clear the library under storage pressure (once there's something to keep). */
function requestPersistentStorage() {
  if (persistRequested || typeof navigator === 'undefined' || !navigator.storage?.persist) return;
  persistRequested = true;
  navigator.storage.persisted().then((yes) => yes || navigator.storage.persist()).catch(() => {});
}

/** Edits from another tab: take them as they are, without undo steps. */
function applyRemote(records: ObjectRecord[]) {
  const byId = new Map(records.map((r) => [r.id, r]));
  useObjects.setState((s) => {
    const objects: MapObject[] = [];
    for (const o of s.objects) {
      const r = byId.get(o.id);
      if (!r) objects.push(o);
      else {
        byId.delete(o.id);
        if (r.deletedAt === undefined) objects.push(r);
      }
    }
    const added = [...byId.values()].filter((r) => r.deletedAt === undefined);
    if (added.length) {
      objects.push(...added);
      objects.sort(byCreation);
    }
    const selectedGone = s.selectedId !== null && !objects.some((o) => o.id === s.selectedId);
    return { objects, selectedId: selectedGone ? null : s.selectedId };
  });
}

let opening: Promise<void> | null = null;

/** Opens the database (migrating data from the previous version if needed) and loads the library. */
export function openLibrary(): Promise<void> {
  opening ??= (async () => {
    try {
      performance.mark('waymark:open-start');
      library = await Library.open({
        onRemoteChange: (records) => {
          applyRemote(records);
          scheduleSnapshot();
        },
        onSaveStatus: (saveStatus) => {
          useObjects.setState({ saveStatus });
          if (saveStatus.state === 'saved') scheduleSnapshot();
        },
        onVersionChange: () =>
          useObjects.setState({ storageError: 'The app was updated in another tab. Reload this page to keep saving.' }),
      });
      performance.mark('waymark:db-open');
      const { objects, tags, fromSnapshot } = await library.load();
      performance.mark('waymark:db-loaded');
      if (!fromSnapshot) scheduleSnapshot();
      // Anything created before the database opened goes after what was stored.
      useObjects.setState((s) => ({
        objects: [...objects, ...s.objects.filter((o) => !objects.some((x) => x.id === o.id))],
        tags,
        hydrated: true,
      }));
      for (const w of early.splice(0)) library.write(w.objects, w.paths);
      if (objects.length) requestPersistentStorage();
    } catch (err) {
      console.error('Could not open the library database', err);
      const reason = err instanceof Error ? err.message : String(err);
      useObjects.setState({
        hydrated: true,
        storageError: `Your data can't be saved on this device (${reason}). Changes will be lost when you close the page.`,
      });
    }
  })();
  return opening;
}

/** Writes anything queued right away (e.g. when the page is being hidden or closed). */
export function flushWrites(): Promise<void> {
  return library?.flush() ?? Promise.resolve();
}

let snapshotTimer: ReturnType<typeof setTimeout> | undefined;

/** Saves the startup snapshot (see db.ts) once things have been quiet for a while, when the browser is idle. */
function scheduleSnapshot(delay = 5000) {
  clearTimeout(snapshotTimer);
  snapshotTimer = setTimeout(() => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => void saveSnapshot(), { timeout: 10_000 });
    else void saveSnapshot();
  }, delay);
}

/** Saves the startup snapshot now (e.g. as the page is hidden). Never throws: it's only an optimization. */
export async function saveSnapshot(): Promise<void> {
  clearTimeout(snapshotTimer);
  const { objects, tags, hydrated } = useObjects.getState();
  if (!library || !hydrated) return;
  await library.saveSnapshot(objects, tags).catch((err) => console.warn('Could not save the startup snapshot', err));
}

export function getLibrary(): Library | null {
  return library;
}
