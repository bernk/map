import { create } from 'zustand';

/** The point along a track being inspected, shared by the elevation chart and the map. */
interface ScrubState {
  objectId: string | null;
  index: number | null;
  /** Who moved it last; the map only pans to follow when the chart drives it. */
  source: 'chart' | 'map' | null;
  set: (objectId: string, index: number, source: 'chart' | 'map') => void;
  clear: () => void;
}

export const useScrub = create<ScrubState>((setState) => ({
  objectId: null,
  index: null,
  source: null,
  set: (objectId, index, source) => setState({ objectId, index, source }),
  clear: () => setState({ objectId: null, index: null, source: null }),
}));
