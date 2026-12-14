import { create } from 'zustand';
import { Library, type ObjectRecord, type SaveStatus, type TagRecord } from '../data/db';
import { describePath } from '../data/pathData';
import { rememberPoints } from '../data/points';
import { createHistory, type Change, type Entry } from './history';
import { newId } from './id';
import type { RestoredLibrary } from '../export/backup';
import { PALETTE, byCreation, type MapObject, type PathObject, type NewMapObject, type Segments, type Tag } from './types';

/**
 * The library in memory. All edits go through the actions below, which update this state immediately,
 * queue the changed records to be written to the device's database, and record an undo step.
 */
/** Anything with undo history: library objects and tags (tags have no `type`). */
export type Item = MapObject | Tag;
export const isTag = (x: Item): x is Tag => !('type' in x);
export type HistoryEntry = Entry<Item>;

interface ObjectState {
  objects: MapObject[];
  /** Live tags, oldest first. */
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
  removeObjects: (ids: string[]) => HistoryEntry | undefined;
  setVisible: (ids: string | string[], visible: boolean) => void;
  /**
   * Adds and removes tags on objects, as one undo step. Tags to add can be given by name (`addNames`):
   * an existing tag with that name (ignoring case) is used, or a new one created.
   */
  editTags: (ids: string[], edit: { add?: string[]; addNames?: string[]; remove?: string[] }, label?: string) => HistoryEntry | undefined;

  /** Creates a tag, or returns the existing one with that name (ignoring case). */
  createTag: (name: string, color?: string) => Tag;
  updateTag: (id: string, patch: TagPatch, opts?: EditOptions) => void;
  /** Deletes tags and takes them off every object; one undo step. */
  deleteTags: (ids: string[]) => HistoryEntry | undefined;
  /** Moves every object tagged with any of `ids` to the `into` tag, then deletes `ids`; one undo step. */
  mergeTags: (ids: string[], into: string) => HistoryEntry | undefined;

  /**
   * Adds a backup's objects and tags (see export/backup.ts) as one undo step. Items already here (same
   * id) are replaced only if the backup's copy is newer; a backup tag with the same name as one here is
   * merged into it.
   */
  restore: (lib: RestoredLibrary, label: string) => RestoreResult;
}

export interface RestoreResult {
  added: number;
  updated: number;
  unchanged: number;
}

/** Editable fields; identity, type, geometry and timestamps aren't. */
export type ObjectPatch = Partial<Pick<MapObject, 'name' | 'notes' | 'color' | 'visible' | 'tags'>>;
export type TagPatch = Partial<Pick<Tag, 'name' | 'color'>>;
export interface EditOptions {
  /** Undo label; defaults to one describing the fields changed. */
  label?: string;
  /** Merge with the previous undo step if it had the same key (e.g. typing in a field). */
  coalesce?: string;
}

let library: Library | null = null;
/** Records written before the database opened, written once it does. */
const early: { objects: ObjectRecord[]; paths: { id: string; segments: Segments }[]; tags: TagRecord[] }[] = [];

function persist(objects: ObjectRecord[], paths: { id: string; segments: Segments }[] = [], tags: TagRecord[] = []) {
  if (library) library.write(objects, paths, tags);
  else early.push({ objects, paths, tags });
}

/**
 * Makes changes take effect: in memory now, in the database a moment later. Deletes are recorded, not
 * erased. Returns the items as stored (with `updatedAt` set), by id.
 */
function apply(changes: Change<Item>[]): Map<string, Item> {
  const now = Date.now();
  const applied = new Map<string, Item>();
  const objs = { updated: new Map<string, MapObject>(), removed: new Set<string>(), records: [] as ObjectRecord[] };
  const tags = { updated: new Map<string, Tag>(), removed: new Set<string>(), records: [] as TagRecord[] };
  for (const c of changes) {
    const v = c.after ?? c.before;
    if (!v) continue;
    const into = (isTag(v) ? tags : objs) as typeof objs | typeof tags;
    if (c.after) {
      const item = { ...c.after, updatedAt: now };
      applied.set(c.id, item);
      (into.updated as Map<string, Item>).set(c.id, item);
      into.removed.delete(c.id);
      (into.records as Item[]).push(item);
    } else if (c.before) {
      into.updated.delete(c.id);
      into.removed.add(c.id);
      (into.records as Item[]).push({ ...c.before, updatedAt: now, deletedAt: now } as unknown as Item);
    }
  }
  useObjects.setState((s) => {
    const next: Partial<ObjectState> = {};
    if (objs.records.length) {
      next.objects = merge(s.objects, objs.updated, objs.removed);
      if (s.selectedId && objs.removed.has(s.selectedId)) next.selectedId = null;
    }
    if (tags.records.length) next.tags = merge(s.tags, tags.updated, tags.removed);
    return next;
  });
  persist(objs.records, [], tags.records);
  return applied;
}

/** A list with some items replaced, removed or added (added ones put in creation order). */
function merge<T extends { id: string; createdAt: number }>(list: T[], updated: Map<string, T>, removed: Set<string>): T[] {
  const seen = new Set<string>();
  let added = false;
  const out: T[] = [];
  for (const o of list) {
    if (removed.has(o.id)) continue;
    seen.add(o.id);
    out.push(updated.get(o.id) ?? o);
  }
  for (const [id, o] of updated)
    if (!seen.has(id)) {
      out.push(o);
      added = true;
    }
  if (added) out.sort(byCreation);
  return out;
}

/** Applies changes and records them as one undo step. */
function commit(label: string, changes: Change<Item>[], coalesce?: string): HistoryEntry | undefined {
  if (changes.length === 0) return;
  const applied = apply(changes);
  return history.record(
    label,
    changes.map((c) => (c.after ? { ...c, after: applied.get(c.id)! } : c)),
    coalesce,
  );
}

export const history = createHistory<Item>((changes) => void apply(changes));
export const useHistory = history.useHistory;

const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const itemsLabel = (objs: { name: string }[]) => (objs.length === 1 ? `“${objs[0].name}”` : plural(objs.length, 'item'));
const tagsLabel = (tags: Tag[]) => (tags.length === 1 ? `tag “${tags[0].name}”` : plural(tags.length, 'tag'));

function patchLabel(patch: ObjectPatch, objs: MapObject[]): string {
  const keys = Object.keys(patch);
  if (keys.length === 1 && keys[0] === 'visible') return `${patch.visible ? 'Show' : 'Hide'} ${itemsLabel(objs)}`;
  if (keys.length === 1 && keys[0] === 'name') return 'Rename';
  if (keys.length === 1 && keys[0] === 'notes') return 'Edit notes';
  if (keys.length === 1 && keys[0] === 'color') return `Change color of ${itemsLabel(objs)}`;
  if (keys.length === 1 && keys[0] === 'tags') return `Change tags of ${itemsLabel(objs)}`;
  return `Edit ${itemsLabel(objs)}`;
}

let lastStamp = 0;
/** Creation times, strictly increasing, so items keep the order they were created in. */
function stamp(): number {
  return (lastStamp = Math.max(Date.now(), lastStamp + 1));
}

const normalize = (name: string) => name.trim().replace(/\s+/g, ' ');
const sameName = (a: string, b: string) => normalize(a).localeCompare(normalize(b), undefined, { sensitivity: 'accent' }) === 0;

/** The tag with this name (ignoring case), if any. */
export function findTag(name: string, tags = useObjects.getState().tags): Tag | undefined {
  return tags.find((t) => sameName(t.name, name));
}

/**
 * Tag ids for names: existing tags where they exist (ignoring case), otherwise new ones. Creating a tag
 * is a change like any other: those are appended to `pending`, to commit along with whatever uses them
 * (tags already in `pending` count as existing).
 */
function resolveTags(names: string[], pending: Change<Item>[]): string[] {
  const ids: string[] = [];
  for (const raw of names) {
    const name = normalize(raw);
    if (!name) continue;
    const known = [...useObjects.getState().tags, ...pending.map((c) => c.after).filter((t): t is Tag => !!t && isTag(t))];
    let tag = findTag(name, known);
    if (!tag) {
      const now = stamp();
      tag = { id: newId(), name, color: PALETTE[known.length % PALETTE.length], createdAt: now, updatedAt: now };
      pending.push({ id: tag.id, before: null, after: tag });
    }
    if (!ids.includes(tag.id)) ids.push(tag.id);
  }
  return ids;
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
    const existing = get().objects.length;
    const paths: { id: string; segments: Segments }[] = [];
    const tagChanges: Change<Item>[] = [];
    const tagIds = new Map<string, string[]>();
    const created = inputs.map((input, i) => {
      const id = newId();
      const createdAt = stamp();
      const { tagNames, ...fields } = input;
      let tags = fields.tags ?? [];
      if (tagNames?.length) {
        const key = tagNames.join('\u0000');
        let ids = tagIds.get(key);
        if (!ids) tagIds.set(key, (ids = resolveTags(tagNames, tagChanges)));
        tags = [...new Set([...tags, ...ids])];
      }
      const base = { visible: true, color: PALETTE[(existing + i) % PALETTE.length] };
      if (fields.type === 'waypoint') return { ...base, ...fields, tags, id, createdAt, updatedAt: createdAt } as MapObject;
      const { segments, described, ...rest } = fields;
      paths.push({ id, segments });
      rememberPoints(id, segments);
      return { ...base, ...rest, tags, ...(described ?? describePath(segments)), id, createdAt, updatedAt: createdAt } as MapObject;
    });
    // Points first, in the same write as the records.
    persist([], paths);
    const entry = commit(label ?? `Import ${itemsLabel(created)}`, [
      ...tagChanges,
      ...created.map((o) => ({ id: o.id, before: null, after: o })),
    ]);
    requestPersistentStorage();
    return entry!.changes.flatMap((c) => (c.after && !isTag(c.after) ? [c.after] : []));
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
    commit(opts.label ?? patchLabel(patch, changes.map((c) => c.before!)), changes, opts.coalesce);
  },

  removeObjects: (ids) => {
    const want = new Set(ids);
    const doomed = get().objects.filter((o) => want.has(o.id));
    return commit(`Delete ${itemsLabel(doomed)}`, doomed.map((o) => ({ id: o.id, before: o, after: null })));
  },

  setVisible: (ids, visible) => get().updateObjects(Array.isArray(ids) ? ids : [ids], { visible }),

  editTags: (ids, edit, label) => {
    const created: Change<Item>[] = [];
    const named = resolveTags(edit.addNames ?? [], created);
    const add = [...new Set([...(edit.add ?? []), ...named])];
    const remove = new Set(edit.remove ?? []);
    const want = new Set(ids);
    const changes: Change<Item>[] = [...created];
    let touched = 0;
    for (const o of get().objects) {
      if (!want.has(o.id)) continue;
      const kept = o.tags.filter((t) => !remove.has(t));
      const tags = [...kept, ...add.filter((t) => !kept.includes(t))];
      if (tags.length === o.tags.length && tags.every((t, i) => t === o.tags[i])) continue;
      changes.push({ id: o.id, before: o, after: { ...o, tags } });
      touched++;
    }
    if (touched === 0 && created.length === 0) return;
    const allTags = [...get().tags, ...created.map((c) => c.after as Tag)];
    const names = (tagIds: string[]) => allTags.filter((t) => tagIds.includes(t.id));
    const objs = get().objects.filter((o) => want.has(o.id));
    const what =
      add.length && !remove.size
        ? `Tag ${itemsLabel(objs)} ${names(add).map((t) => `“${t.name}”`).join(', ')}`
        : remove.size && !add.length
          ? `Remove ${tagsLabel(names([...remove]))} from ${itemsLabel(objs)}`
          : `Change tags of ${itemsLabel(objs)}`;
    return commit(label ?? what, changes);
  },

  createTag: (name, color) => {
    const existing = findTag(name);
    if (existing) return existing;
    const created: Change<Item>[] = [];
    resolveTags([name], created);
    if (!created.length) throw new Error('A tag needs a name');
    const tag = { ...(created[0].after as Tag), ...(color ? { color } : {}) };
    const entry = commit(`Create tag “${tag.name}”`, [{ id: tag.id, before: null, after: tag }]);
    return entry!.changes[0].after as Tag;
  },

  updateTag: (id, patch, opts = {}) => {
    const tag = get().tags.find((t) => t.id === id);
    if (!tag) return;
    const next = { ...tag, ...patch };
    if (patch.name !== undefined) next.name = normalize(patch.name) || tag.name;
    if (next.name === tag.name && next.color === tag.color) return;
    const label = opts.label ?? (patch.name !== undefined ? `Rename tag “${tag.name}”` : `Change color of tag “${tag.name}”`);
    commit(label, [{ id, before: tag, after: next }], opts.coalesce);
  },

  deleteTags: (ids) => {
    const doomed = get().tags.filter((t) => ids.includes(t.id));
    if (doomed.length === 0) return;
    const gone = new Set(doomed.map((t) => t.id));
    const changes: Change<Item>[] = [];
    for (const o of get().objects)
      if (o.tags.some((t) => gone.has(t))) changes.push({ id: o.id, before: o, after: { ...o, tags: o.tags.filter((t) => !gone.has(t)) } });
    for (const t of doomed) changes.push({ id: t.id, before: t, after: null });
    return commit(`Delete ${tagsLabel(doomed)}`, changes);
  },

  mergeTags: (ids, into) => {
    const target = get().tags.find((t) => t.id === into);
    const doomed = get().tags.filter((t) => ids.includes(t.id) && t.id !== into);
    if (!target || doomed.length === 0) return;
    const gone = new Set(doomed.map((t) => t.id));
    const changes: Change<Item>[] = [];
    for (const o of get().objects) {
      if (!o.tags.some((t) => gone.has(t))) continue;
      const tags = o.tags.filter((t) => !gone.has(t));
      if (!tags.includes(into)) tags.push(into);
      changes.push({ id: o.id, before: o, after: { ...o, tags } });
    }
    for (const t of doomed) changes.push({ id: t.id, before: t, after: null });
    return commit(`Merge ${tagsLabel(doomed)} into “${target.name}”`, changes);
  },

  restore: (lib, label) => {
    const changes: Change<Item>[] = [];
    const tagIds = new Map<string, string>();
    const liveTags = new Map(get().tags.map((t) => [t.id, t]));
    for (const t of lib.tags) {
      const here = liveTags.get(t.id);
      if (here) {
        tagIds.set(t.id, t.id);
        if (t.updatedAt > here.updatedAt && (here.name !== t.name || here.color !== t.color))
          changes.push({ id: t.id, before: here, after: { ...here, name: t.name, color: t.color } });
        continue;
      }
      const sameName = findTag(t.name);
      if (sameName) tagIds.set(t.id, sameName.id);
      else {
        tagIds.set(t.id, t.id);
        changes.push({ id: t.id, before: null, after: { id: t.id, name: t.name, color: t.color, createdAt: t.createdAt, updatedAt: t.updatedAt } });
      }
    }

    const live = new Map(get().objects.map((o) => [o.id, o]));
    const paths: { id: string; segments: Segments }[] = [];
    const result: RestoreResult = { added: 0, updated: 0, unchanged: 0 };
    for (const { segments, ...stored } of lib.objects) {
      const tags = [...new Set((stored.tags ?? []).map((t) => tagIds.get(t)).filter((t): t is string => !!t))];
      const here = live.get(stored.id);
      if (here) {
        if (stored.updatedAt > here.updatedAt) {
          // Geometry never changes, so the copy here keeps its points, summary and preview.
          const { summary: _s, preview: _p, ...fields } = stored as Partial<PathObject>;
          changes.push({ id: here.id, before: here, after: { ...here, ...fields, tags, type: here.type } as MapObject });
          result.updated++;
        } else result.unchanged++;
        continue;
      }
      let obj: MapObject;
      if (stored.type === 'waypoint') obj = { ...stored, tags } as MapObject;
      else {
        if (!segments?.length) continue; // a path without points can't be drawn
        paths.push({ id: stored.id, segments });
        rememberPoints(stored.id, segments);
        obj = { ...stored, tags, ...describePath(segments) } as MapObject;
      }
      changes.push({ id: obj.id, before: null, after: obj });
      result.added++;
    }
    persist([], paths);
    commit(label, changes);
    if (result.added) requestPersistentStorage();
    return result;
  },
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
function applyRemote(records: ObjectRecord[], tagRecords: TagRecord[]) {
  const split = <T extends { id: string; deletedAt?: number }>(rs: T[]) => {
    const updated = new Map<string, T>(), removed = new Set<string>();
    for (const r of rs) {
      if (r.deletedAt === undefined) updated.set(r.id, r);
      else removed.add(r.id);
    }
    return { updated, removed };
  };
  const o = split(records), t = split(tagRecords);
  useObjects.setState((s) => {
    const objects = records.length ? merge(s.objects, o.updated as Map<string, MapObject>, o.removed) : s.objects;
    const tags = tagRecords.length ? merge(s.tags, t.updated as Map<string, Tag>, t.removed) : s.tags;
    const selectedGone = s.selectedId !== null && o.removed.has(s.selectedId);
    return { objects, tags, selectedId: selectedGone ? null : s.selectedId };
  });
}

let opening: Promise<void> | null = null;

/** Opens the database (migrating data from the previous version if needed) and loads the library. */
export function openLibrary(): Promise<void> {
  opening ??= (async () => {
    try {
      performance.mark('waymark:open-start');
      library = await Library.open({
        onRemoteChange: (records, tagRecords) => {
          applyRemote(records, tagRecords);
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
      useObjects.setState((s) => {
        const ids = new Set(objects.map((o) => o.id)), tagIds = new Set(tags.map((t) => t.id));
        return {
          objects: [...objects, ...s.objects.filter((o) => !ids.has(o.id))],
          tags: [...tags, ...s.tags.filter((t) => !tagIds.has(t.id))],
          hydrated: true,
        };
      });
      for (const w of early.splice(0)) library.write(w.objects, w.paths, w.tags);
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
