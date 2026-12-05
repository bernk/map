import { useEffect, useRef } from 'react';
import type { AddLayerObject, GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import type { Feature, FeatureCollection } from 'geojson';

type Id = string | number;

/**
 * Owns one GeoJSON source and the layers drawn from it for the lifetime of the calling component.
 * `layers` must be stable (define it at module scope).
 *
 * When every feature has an `id`, changes are sent to the map as a diff of the features that were added,
 * removed or replaced (compared by object identity), rather than the whole collection. Re-sending
 * everything means copying every coordinate to the map's worker on the main thread, which stalls the
 * page for seconds with a large library; a diff costs only what changed. So keep unchanged features
 * identical between renders (cache them per object).
 */
export function useGeoJsonLayers(map: MLMap, sourceId: string, data: FeatureCollection, layers: AddLayerObject[]) {
  const sent = useRef<Map<Id, Feature> | null>(null);

  useEffect(() => {
    map.addSource(sourceId, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    for (const l of layers) map.addLayer(l);
    sent.current = null;
    return () => {
      sent.current = null;
      // The map may already be gone if the whole MapView unmounted.
      if (!map.style) return;
      for (const l of layers) if (map.getLayer(l.id)) map.removeLayer(l.id);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };
  }, [map, sourceId, layers]);

  useEffect(() => {
    const source = map.getSource(sourceId) as GeoJSONSource | undefined;
    if (!source) return;
    const next = new Map<Id, Feature>();
    for (const f of data.features) {
      if (f.id === undefined || next.has(f.id)) {
        // Not diffable: send it all.
        sent.current = null;
        source.setData(data);
        return;
      }
      next.set(f.id, f);
    }
    const prev = sent.current;
    sent.current = next;
    if (!prev) {
      source.setData(data);
      return;
    }
    const remove: Id[] = [];
    const add: Feature[] = [];
    for (const [id, f] of prev) {
      const now = next.get(id);
      if (!now) remove.push(id);
      else if (now !== f) {
        remove.push(id);
        add.push(now);
      }
    }
    for (const [id, f] of next) if (!prev.has(id)) add.push(f);
    if (remove.length || add.length) source.updateData({ remove, add });
  }, [map, sourceId, data]);
}

