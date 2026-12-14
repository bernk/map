import { create } from 'zustand';
import { useObjects } from './store';
import { compileFilter, useFilter, type Reason } from './filter';
import type { MapObject } from './types';

/**
 * What the filter does to the library right now, kept up to date as either changes. Computed once here
 * for the map layers, the list and the counts to share.
 */
interface Visibility {
  /** Objects the filter hides, with the reasons. Individually hidden objects aren't included unless filtered too. */
  filtered: Map<string, Reason[]>;
  /** Objects shown on the map: not filtered out and not individually hidden. */
  visibleCount: number;
}

export const useVisibility = create<Visibility>(() => ({ filtered: new Map(), visibleCount: 0 }));

/** Shown on the map? */
export const isShown = (o: MapObject, filtered: Map<string, Reason[]>) => o.visible && !filtered.has(o.id);

function compute() {
  const { objects, tags } = useObjects.getState();
  const reasons = compileFilter(useFilter.getState(), tags);
  const filtered = new Map<string, Reason[]>();
  let visibleCount = 0;
  for (const o of objects) {
    const r = reasons(o);
    if (r.length) filtered.set(o.id, r);
    else if (o.visible) visibleCount++;
  }
  const prev = useVisibility.getState();
  // Keep the same map when nothing changed, so consumers don't redo work.
  const same = prev.filtered.size === filtered.size && [...filtered.keys()].every((id) => sameReasons(prev.filtered.get(id), filtered.get(id)!));
  useVisibility.setState({ filtered: same ? prev.filtered : filtered, visibleCount });
}

function sameReasons(a: Reason[] | undefined, b: Reason[]) {
  return !!a && a.length === b.length && a.every((r, i) => r.kind === b[i].kind && (r as { tagId?: string }).tagId === (b[i] as { tagId?: string }).tagId);
}

let lastObjects = useObjects.getState().objects;
let lastTags = useObjects.getState().tags;
useObjects.subscribe((s) => {
  if (s.objects === lastObjects && s.tags === lastTags) return;
  lastObjects = s.objects;
  lastTags = s.tags;
  compute();
});
useFilter.subscribe(compute);
compute();
