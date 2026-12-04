import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { del, get, set } from 'idb-keyval';
import { PALETTE, type MapObject, type NewMapObject } from './types';
import { newId } from './id';

interface ObjectState {
  objects: MapObject[];
  selectedId: string | null;
  hydrated: boolean;
  addObjects: (objs: NewMapObject[]) => MapObject[];
  updateObject: (id: string, patch: Partial<MapObject>) => void;
  removeObject: (id: string) => void;
  select: (id: string | null) => void;
  setVisible: (id: string, visible: boolean) => void;
}

/** IndexedDB-backed storage: objects (and later, photo blobs) can be far larger than localStorage allows. */
const idbStorage = createJSONStorage(() => ({
  getItem: async (name: string) => (await get<string>(name)) ?? null,
  setItem: (name: string, value: string) => set(name, value),
  removeItem: (name: string) => del(name),
}));

export const useObjects = create<ObjectState>()(
  persist(
    (setState, getState) => ({
      objects: [],
      selectedId: null,
      hydrated: false,

      addObjects: (inputs) => {
        const existing = getState().objects.length;
        const created = inputs.map(
          (o, i) =>
            ({
              visible: true,
              color: PALETTE[(existing + i) % PALETTE.length],
              ...o,
              id: newId(),
              createdAt: Date.now(),
            }) as MapObject,
        );
        setState((s) => ({ objects: [...s.objects, ...created] }));
        return created;
      },

      updateObject: (id, patch) =>
        setState((s) => ({
          objects: s.objects.map((o) => (o.id === id ? ({ ...o, ...patch, id, type: o.type } as MapObject) : o)),
        })),

      removeObject: (id) =>
        setState((s) => ({
          objects: s.objects.filter((o) => o.id !== id),
          selectedId: s.selectedId === id ? null : s.selectedId,
        })),

      select: (id) => setState({ selectedId: id }),

      setVisible: (id, visible) => getState().updateObject(id, { visible }),
    }),
    {
      name: 'waymark-objects',
      version: 1,
      storage: idbStorage,
      partialize: (s) => ({ objects: s.objects }),
      onRehydrateStorage: () => () => useObjects.setState({ hydrated: true }),
    },
  ),
);

export const selectSelected = (s: ObjectState) => s.objects.find((o) => o.id === s.selectedId) ?? null;
