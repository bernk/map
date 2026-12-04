import { useEffect } from 'react';
import type { AddLayerObject, GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';

/**
 * Owns one GeoJSON source and the layers drawn from it for the lifetime of the calling component.
 * `layers` must be stable (define it at module scope).
 */
export function useGeoJsonLayers(map: MLMap, sourceId: string, data: FeatureCollection, layers: AddLayerObject[]) {
  useEffect(() => {
    map.addSource(sourceId, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    for (const l of layers) map.addLayer(l);
    return () => {
      // The map may already be gone if the whole MapView unmounted.
      if (!map.style) return;
      for (const l of layers) if (map.getLayer(l.id)) map.removeLayer(l.id);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };
  }, [map, sourceId, layers]);

  useEffect(() => {
    (map.getSource(sourceId) as GeoJSONSource | undefined)?.setData(data);
  }, [map, sourceId, data]);
}

/** Line casings etc. widen when an object is selected. */
export const whenSelected = <T,>(yes: T, no: T) => ['case', ['get', 'selected'], yes, no] as unknown as T;
