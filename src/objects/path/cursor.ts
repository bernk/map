import { create } from 'zustand';
import type { ProfilePoint } from './profile';

/**
 * The scrub position and reference point on the selected path, shared by the profile chart and the map.
 * Indices refer to `points` (a profile's point array); they're only meaningful for that exact profile,
 * so a cursor whose points differ from the current profile is treated as empty.
 */
interface CursorState {
  points: ProfilePoint[] | null;
  index: number | null;
  /** Who moved the scrubber last; the map only pans to follow when the chart drives it. */
  source: 'chart' | 'map' | null;
  refIndex: number | null;
  scrub: (points: ProfilePoint[], index: number, source: 'chart' | 'map') => void;
  setRef: (points: ProfilePoint[], index: number) => void;
  clearRef: () => void;
  clear: () => void;
}

const EMPTY = { points: null, index: null, source: null, refIndex: null } as const;

export const useCursor = create<CursorState>((set, get) => ({
  ...EMPTY,
  scrub: (points, index, source) =>
    set(get().points === points ? { index, source } : { ...EMPTY, points, index, source }),
  setRef: (points, index) =>
    set(get().points === points ? { refIndex: index } : { ...EMPTY, points, refIndex: index, index, source: 'chart' }),
  clearRef: () => set({ refIndex: null }),
  clear: () => set(EMPTY),
}));

/** The cursor as it applies to one profile. */
export function usePathCursor(points: ProfilePoint[]) {
  const c = useCursor();
  const mine = c.points === points;
  return { index: mine ? c.index : null, refIndex: mine ? c.refIndex : null, source: mine ? c.source : null };
}
