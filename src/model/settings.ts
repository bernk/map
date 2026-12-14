import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Units = 'imperial' | 'metric';
export type CoordFormat = 'dd' | 'dms';
export type ListSort = 'added' | 'name' | 'date' | 'length';

interface SettingsState {
  basemapId: string;
  hillshade: boolean;
  terrain3d: boolean;
  units: Units;
  coordFormat: CoordFormat;
  sidebarOpen: boolean;
  /** Whether the bottom panel (e.g. a track's elevation profile) is shown for the selected object. */
  profileOpen: boolean;
  /** Order of the sidebar list. */
  listSort: ListSort;
  /** List only items within the map's current view. */
  listInView: boolean;
  view: { center: [number, number]; zoom: number; bearing: number; pitch: number };
  set: (patch: Partial<Omit<SettingsState, 'set'>>) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (setState) => ({
      basemapId: 'opentopo',
      hillshade: false,
      terrain3d: false,
      units: 'imperial',
      coordFormat: 'dd',
      sidebarOpen: true,
      profileOpen: true,
      listSort: 'added',
      listInView: false,
      view: { center: [-121.76, 46.85], zoom: 9, bearing: 0, pitch: 0 },
      set: (patch) => setState(patch),
    }),
    { name: 'waymark-settings', version: 1 },
  ),
);
