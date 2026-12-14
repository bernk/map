import { useEffect, useRef } from 'react';
import type { AddLayerObject, FilterSpecification, GeoJSONSource, GeoJSONSourceDiff, Map as MLMap } from 'maplibre-gl';
import type { Feature, Geometry } from 'geojson';
import { useSelection } from '../model/selection';

/**
 * One object drawn on the map. Geometry is compared by identity (it never changes in place): a path's
 * preview lines (flat [lon, lat, …] arrays), or a point as a 2-element Float64Array.
 */
export interface SourceItem {
  id: string;
  geometry: Float64Array[] | Float64Array;
  props: Record<string, string | number | boolean>;
}

export interface BuildRequest {
  id: number;
  items: SourceItem[];
}

/** Adding more than this many items at once rebuilds the whole source off the main thread instead. */
const MAX_DIFF_ADDS = 200;

let worker: Worker | null = null;
let nextBuild = 1;
const builds = new Map<number, (bytes: Uint8Array) => void>();

/** GeoJSON text for items, built in a worker; resolves to a blob URL the map can load. */
function buildUrl(items: SourceItem[]): Promise<string> {
  worker ??= new Worker(new URL('./geojson.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<{ id: number; bytes: Uint8Array }>) => {
    builds.get(e.data.id)?.(e.data.bytes);
    builds.delete(e.data.id);
  };
  const id = nextBuild++;
  return new Promise((resolve) => {
    builds.set(id, (bytes) => resolve(URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/json' }))));
    worker!.postMessage({ id, items } satisfies BuildRequest);
  });
}

function toFeature(it: SourceItem): Feature {
  const geometry: Geometry = Array.isArray(it.geometry)
    ? { type: 'MultiLineString', coordinates: it.geometry.map((flat) => Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2], flat[i * 2 + 1]])) }
    : { type: 'Point', coordinates: [it.geometry[0], it.geometry[1]] };
  return { type: 'Feature', id: it.id, properties: it.props, geometry };
}

/**
 * Owns a GeoJSON source of library objects and the layers drawn from it, kept in step with `items`
 * cheaply at any library size:
 *
 * - The first load (and any large addition) is built as GeoJSON text in a worker and loaded by URL, so
 *   the main thread never copies thousands of paths coordinate by coordinate.
 * - After that, changes go as diffs: property updates (visibility, color, selection) without geometry,
 *   and only new or deleted objects added or removed.
 *
 * Hidden objects stay in the source with `visible: false`; layers filter on it (see VISIBLE).
 */
export function useObjectSource(map: MLMap, sourceId: string, layers: AddLayerObject[], items: SourceItem[]) {
  const state = useRef<{ sent: Map<string, SourceItem> | null; busy: boolean; latest: SourceItem[] }>({
    sent: null,
    busy: false,
    latest: items,
  });

  useEffect(() => {
    map.addSource(sourceId, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    for (const l of layers) map.addLayer(l);
    state.current.sent = null;
    return () => {
      state.current.sent = null;
      if (!map.style) return; // the whole map is gone
      for (const l of layers) if (map.getLayer(l.id)) map.removeLayer(l.id);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };
  }, [map, sourceId, layers]);

  useEffect(() => {
    const s = state.current;
    s.latest = items;
    if (s.busy) return; // the build in progress catches up with `latest` when it finishes

    const sync = async () => {
      const source = map.getSource(sourceId) as GeoJSONSource | undefined;
      if (!source) return;
      const target = s.latest;
      const prev = s.sent;
      const next = new Map(target.map((it) => [it.id, it]));

      const remove: string[] = [];
      const add: SourceItem[] = [];
      const update: NonNullable<GeoJSONSourceDiff['update']> = [];
      if (prev) {
        for (const [id, old] of prev) {
          const now = next.get(id);
          if (!now) remove.push(id);
          else if (now.geometry !== old.geometry) {
            remove.push(id);
            add.push(now);
          } else if (now.props !== old.props) {
            const changed = Object.keys(now.props).filter((k) => now.props[k] !== old.props[k]);
            if (changed.length) update.push({ id, addOrUpdateProperties: changed.map((key) => ({ key, value: now.props[key] })) });
          }
        }
        for (const [id, it] of next) if (!prev.has(id)) add.push(it);
      }

      if (!prev || add.length > MAX_DIFF_ADDS) {
        s.busy = true;
        try {
          const url = await buildUrl(target);
          if (map.getSource(sourceId) === source) await source.setData(url);
          URL.revokeObjectURL(url);
          s.sent = next;
        } finally {
          s.busy = false;
        }
        if (s.latest !== target) await sync();
        return;
      }
      s.sent = next;
      if (remove.length || add.length || update.length) source.updateData({ remove, add: add.map(toFeature), update });
    };
    sync().catch((err) => console.error(`Couldn't update the map's ${sourceId}`, err));
  }, [map, sourceId, items]);
}

/** Layer filter: draw only visible objects. */
export const VISIBLE: FilterSpecification = ['==', ['get', 'visible'], true];

/** Line casings etc. widen when an object is selected. */
export const whenSelected = <T,>(yes: T, no: T) => ['case', ['==', ['get', 'selected'], true], yes, no] as unknown as T;

/** Highlight color for the multi-selection. */
export const SELECTION_COLOR = '#ffd43b';

/** Filter matching nothing; selection layers start with it. */
export const NOTHING: FilterSpecification = ['==', ['get', 'id'], ''];

/** Keeps a selection-highlight layer's filter on the multi-selected objects. */
export function useSelectionFilter(map: MLMap, layerId: string) {
  const ids = useSelection((s) => s.ids);
  useEffect(() => {
    if (!map.getLayer(layerId)) return;
    map.setFilter(layerId, ids.size ? (['all', VISIBLE, ['in', ['get', 'id'], ['literal', [...ids]]]] as FilterSpecification) : NOTHING);
  }, [map, layerId, ids]);
}
