import { useEffect, useMemo } from 'react';
import type { FilterSpecification, Map } from 'maplibre-gl';
import type { Feature, FeatureCollection, MultiLineString } from 'geojson';
import { useObjects } from '../../model/store';
import type { PathObject } from '../../model/types';

/** Coordinates per preview, cached: they never change, and edits to a path keep its preview array. */
const coordCache = new WeakMap<Float64Array[], number[][][]>();

function previewCoords(preview: Float64Array[]): number[][][] {
  let c = coordCache.get(preview);
  if (!c) {
    c = preview.map((flat) => {
      const line: number[][] = new Array(flat.length / 2);
      for (let i = 0; i < line.length; i++) line[i] = [flat[i * 2], flat[i * 2 + 1]];
      return line;
    });
    coordCache.set(preview, c);
  }
  return c;
}

/**
 * Visible paths of one type as GeoJSON, drawn from their simplified previews. Selection isn't part of
 * this data (the selected path is drawn on top by PathOverlay), so selecting doesn't redraw every path.
 */
export function usePathFeatures(type: PathObject['type']): FeatureCollection {
  const objects = useObjects((s) => s.objects);
  return useMemo(() => {
    const features: Feature<MultiLineString>[] = [];
    for (const o of objects) {
      if (o.type !== type || !o.visible) continue;
      features.push({
        type: 'Feature',
        properties: { id: o.id, color: o.color },
        geometry: { type: 'MultiLineString', coordinates: previewCoords(o.preview) },
      });
    }
    return { type: 'FeatureCollection', features };
  }, [objects, type]);
}

/**
 * Leaves the selected path out of the drawn (not the clickable) layers: PathOverlay draws it at full
 * resolution, and its simplified copy shouldn't show beside it at high zoom. A filter change doesn't
 * re-process the source's data, so this stays cheap however many paths there are.
 */
export function useHideSelected(map: Map, layerIds: string[]) {
  const selectedId = useObjects((s) => s.selectedId);
  useEffect(() => {
    const filter: FilterSpecification | null = selectedId ? ['!=', ['get', 'id'], selectedId] : null;
    for (const id of layerIds) if (map.getLayer(id)) map.setFilter(id, filter);
  }, [map, layerIds, selectedId]);
}
