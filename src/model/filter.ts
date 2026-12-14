import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { isPath, type MapObject, type ObjectType, type Tag } from './types';

/**
 * Which objects are shown on the map (and listed): tags and built-in attributes, per docs/PLAN.md.
 *
 * Each tag is neutral (absent), shown or hidden. An object is visible when all of these hold:
 * 1. it isn't individually hidden (`visible` on the object itself, not part of this filter);
 * 2. it has none of the hidden tags (hiding wins);
 * 3. if any tags are shown, it has at least one of them;
 * 4. it passes the attribute filters (type, date, length, source file).
 *
 * Untagged objects are matched by the UNTAGGED pseudo-tag. The filter is view state: saved on the device,
 * not in the library, and not undoable.
 */
export type TagState = 'shown' | 'hidden';
export const UNTAGGED = ':untagged';

export interface Filter {
  tags: Record<string, TagState>;
  hiddenTypes: ObjectType[];
  /** Local dates, YYYY-MM-DD, inclusive. */
  from?: string;
  to?: string;
  /** Path length bounds in meters. Waypoints aren't affected. */
  minLength?: number;
  maxLength?: number;
  /** Source file name contains this (ignoring case). */
  file?: string;
}

export const EMPTY_FILTER: Filter = { tags: {}, hiddenTypes: [] };

interface FilterStore extends Filter {
  setTag: (id: string, state: TagState | undefined) => void;
  set: (patch: Partial<Filter>) => void;
  clear: () => void;
  /** Clears the attribute filters, keeping tag states. */
  clearAttributes: () => void;
}

export const useFilter = create<FilterStore>()(
  persist(
    (set) => ({
      ...EMPTY_FILTER,
      setTag: (id, state) =>
        set((s) => {
          const tags = { ...s.tags };
          if (state) tags[id] = state;
          else delete tags[id];
          return { tags };
        }),
      set: (patch) => set(patch),
      clear: () => set({ ...EMPTY_FILTER, from: undefined, to: undefined, minLength: undefined, maxLength: undefined, file: undefined }),
      clearAttributes: () =>
        set({ hiddenTypes: [], from: undefined, to: undefined, minLength: undefined, maxLength: undefined, file: undefined }),
    }),
    {
      name: 'waymark-filter',
      version: 1,
      partialize: ({ tags, hiddenTypes, from, to, minLength, maxLength, file }) => ({ tags, hiddenTypes, from, to, minLength, maxLength, file }),
    },
  ),
);

/** Why the filter hides an object. */
export type Reason =
  | { kind: 'hiddenTag'; tagId: string }
  | { kind: 'notShown' }
  | { kind: 'type' }
  | { kind: 'before' }
  | { kind: 'after' }
  | { kind: 'short' }
  | { kind: 'long' }
  | { kind: 'file' };

/** When an object happened: a path's first recorded time, a waypoint's time, or else when it was added. */
export function objectDate(o: MapObject): number {
  if (isPath(o)) return o.summary.start ?? o.createdAt;
  return o.time ?? o.createdAt;
}

const localDay = (ymd: string, endOfDay: boolean) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return endOfDay ? new Date(y, m - 1, d + 1).getTime() - 1 : new Date(y, m - 1, d).getTime();
};

export function filterActive(f: Filter): boolean {
  return (
    Object.keys(f.tags).length > 0 ||
    f.hiddenTypes.length > 0 ||
    !!f.from ||
    !!f.to ||
    f.minLength !== undefined ||
    f.maxLength !== undefined ||
    !!f.file
  );
}

/** Number of attribute filters in use (for a badge). */
export function attributeCount(f: Filter): number {
  return (
    (f.hiddenTypes.length ? 1 : 0) +
    (f.from || f.to ? 1 : 0) +
    (f.minLength !== undefined || f.maxLength !== undefined ? 1 : 0) +
    (f.file ? 1 : 0)
  );
}

/**
 * A function giving the reasons the filter hides an object (empty if it doesn't). States for tags that no
 * longer exist are ignored.
 */
export function compileFilter(f: Filter, tags: Tag[]): (o: MapObject) => Reason[] {
  const live = new Set(tags.map((t) => t.id));
  live.add(UNTAGGED);
  const hidden = new Set<string>();
  const shown = new Set<string>();
  for (const [id, state] of Object.entries(f.tags)) {
    if (!live.has(id)) continue;
    (state === 'hidden' ? hidden : shown).add(id);
  }
  const types = new Set(f.hiddenTypes);
  const from = f.from ? localDay(f.from, false) : -Infinity;
  const to = f.to ? localDay(f.to, true) : Infinity;
  const min = f.minLength ?? -Infinity;
  const max = f.maxLength ?? Infinity;
  const file = f.file?.trim().toLowerCase();
  const none: Reason[] = [];

  return (o) => {
    let out = none;
    const add = (r: Reason) => (out === none ? (out = [r]) : out.push(r));
    if (hidden.size || shown.size) {
      const own = o.tags.length ? o.tags : [UNTAGGED];
      let anyShown = false;
      for (const t of own) {
        if (hidden.has(t)) add({ kind: 'hiddenTag', tagId: t });
        if (shown.has(t)) anyShown = true;
      }
      if (shown.size && !anyShown) add({ kind: 'notShown' });
    }
    if (types.has(o.type)) add({ kind: 'type' });
    if (f.from || f.to) {
      const d = objectDate(o);
      if (d < from) add({ kind: 'before' });
      if (d > to) add({ kind: 'after' });
    }
    if (isPath(o)) {
      if (o.summary.distance < min) add({ kind: 'short' });
      if (o.summary.distance > max) add({ kind: 'long' });
    }
    if (file && !(o.sourceFile ?? '').toLowerCase().includes(file)) add({ kind: 'file' });
    return out;
  };
}
