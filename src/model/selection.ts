import { create } from 'zustand';
import { useObjects } from './store';

/**
 * The multi-selection, for batch actions. Separate from `selectedId` (the one object whose details are
 * open). Items get selected with Shift/Cmd/Ctrl-clicks and checkboxes, or in selection mode (the Select
 * button, for phones, which have no such keys), where tapping a row selects it instead of opening it.
 */
interface SelectionState {
  ids: ReadonlySet<string>;
  /** Selection mode: plain clicks select. */
  active: boolean;
  /** The row a Shift-click range starts from. */
  anchor: string | null;
  toggle: (id: string) => void;
  /** Selects the rows from the anchor to `id`, in `order` (the list's current order). */
  extendTo: (id: string, order: readonly string[]) => void;
  add: (ids: Iterable<string>) => void;
  set: (ids: Iterable<string>) => void;
  start: () => void;
  clear: () => void;
}

export const useSelection = create<SelectionState>()((set, get) => ({
  ids: new Set(),
  active: false,
  anchor: null,
  toggle: (id) => {
    const ids = new Set(get().ids);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    set({ ids, anchor: id });
  },
  extendTo: (id, order) => {
    const { anchor } = get();
    const a = anchor ? order.indexOf(anchor) : -1;
    const b = order.indexOf(id);
    if (a < 0 || b < 0) return get().toggle(id);
    const ids = new Set(get().ids);
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) ids.add(order[i]);
    set({ ids });
  },
  add: (more) => {
    const ids = new Set(get().ids);
    for (const id of more) ids.add(id);
    set({ ids });
  },
  set: (ids) => set({ ids: new Set(ids), anchor: null }),
  start: () => set({ active: true }),
  clear: () => set({ ids: new Set(), active: false, anchor: null }),
}));

// Deleted objects leave the selection.
useObjects.subscribe((s, prev) => {
  if (s.objects === prev.objects) return;
  const { ids } = useSelection.getState();
  if (ids.size === 0) return;
  const live = new Set(s.objects.map((o) => o.id));
  const kept = [...ids].filter((id) => live.has(id));
  if (kept.length !== ids.size) useSelection.setState({ ids: new Set(kept) });
});

/** Whether the batch bar and checkboxes show: something is selected, or selection mode is on. */
export const selectingNow = (s: SelectionState) => s.active || s.ids.size > 0;
