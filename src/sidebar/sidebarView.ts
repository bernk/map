import { create } from 'zustand';

/** Which panel the sidebar shows when no object is open: the list, or tags and the filter. */
export const useSidebarView = create<{ view: 'list' | 'filter'; set: (view: 'list' | 'filter') => void }>()((set) => ({
  view: 'list',
  set: (view) => set({ view }),
}));
