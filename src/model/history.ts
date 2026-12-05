import { create } from 'zustand';

/** One object's state before and after an edit; null means it didn't exist (or was deleted). */
export interface Change<T> {
  id: string;
  before: T | null;
  after: T | null;
}

export interface Entry<T> {
  /** Describes the edit, e.g. "Delete 3 items"; shown when it's undone or redone. */
  label: string;
  changes: Change<T>[];
  /** Consecutive edits with the same key (e.g. typing in one field) merge into one undo step. */
  coalesce?: string;
  at: number;
}

/** Edits with the same coalesce key this close together (ms) merge. */
export const COALESCE_MS = 4000;
const LIMIT = 500;

/**
 * Undo and redo stacks of snapshot changes. `apply` makes a set of changes take effect (it's given
 * the inverse changes to undo).
 */
export function createHistory<T>(apply: (changes: Change<T>[]) => void) {
  const store = create<{ undo: Entry<T>[]; redo: Entry<T>[] }>(() => ({ undo: [], redo: [] }));

  const invert = (changes: Change<T>[]): Change<T>[] =>
    changes.map((c) => ({ id: c.id, before: c.after, after: c.before })).reverse();

  return {
    useHistory: store,

    /** Record an edit that has already been applied. */
    record(label: string, changes: Change<T>[], coalesce?: string): Entry<T> | undefined {
      if (changes.length === 0) return;
      const now = Date.now();
      const { undo } = store.getState();
      const top = undo[undo.length - 1];
      if (coalesce && top?.coalesce === coalesce && now - top.at < COALESCE_MS) {
        const merged = new Map(top.changes.map((c) => [c.id, c]));
        for (const c of changes) {
          const prev = merged.get(c.id);
          merged.set(c.id, prev ? { ...prev, after: c.after } : c);
        }
        const entry = { ...top, changes: [...merged.values()], at: now };
        store.setState({ undo: [...undo.slice(0, -1), entry], redo: [] });
        return entry;
      }
      const entry = { label, changes, coalesce, at: now };
      store.setState({ undo: [...undo, entry].slice(-LIMIT), redo: [] });
      return entry;
    },

    /** Stops the latest entry merging with the next edit (e.g. when a text field loses focus). */
    seal() {
      const { undo } = store.getState();
      const top = undo[undo.length - 1];
      if (top?.coalesce) store.setState({ undo: [...undo.slice(0, -1), { ...top, coalesce: undefined }] });
    },

    undo(): Entry<T> | undefined {
      const { undo, redo } = store.getState();
      const entry = undo[undo.length - 1];
      if (!entry) return;
      apply(invert(entry.changes));
      store.setState({ undo: undo.slice(0, -1), redo: [...redo, { ...entry, coalesce: undefined }] });
      return entry;
    },

    redo(): Entry<T> | undefined {
      const { undo, redo } = store.getState();
      const entry = redo[redo.length - 1];
      if (!entry) return;
      apply(entry.changes);
      store.setState({ undo: [...undo, entry], redo: redo.slice(0, -1) });
      return entry;
    },

    clear() {
      store.setState({ undo: [], redo: [] });
    },
  };
}
