import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Map as MLMap } from 'maplibre-gl';

interface MapCtx {
  map: MLMap | null;
  setMap: (m: MLMap | null) => void;
}

const Ctx = createContext<MapCtx>({ map: null, setMap: () => {} });

/** Shares the MapLibre instance with the map's layer components and with UI outside the map (sidebar etc). */
export function MapProvider({ children }: { children: ReactNode }) {
  const [map, setMap] = useState<MLMap | null>(null);
  return <Ctx.Provider value={{ map, setMap }}>{children}</Ctx.Provider>;
}

export const useMap = () => useContext(Ctx).map;
export const useSetMap = () => useContext(Ctx).setMap;
