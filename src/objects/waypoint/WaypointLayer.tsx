import { useMemo } from 'react';
import type { AddLayerObject } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { useMap } from '../../map/MapContext';
import { useGeoJsonLayers, whenSelected } from '../../map/useGeoJsonLayers';
import { useObjects } from '../../model/store';
import type { Waypoint } from '../../model/types';

// Basic waypoint rendering; the full waypoint feature comes later.

const WAYPOINT_LAYERS: AddLayerObject[] = [
  {
    id: 'waypoint-circle',
    type: 'circle',
    source: 'waypoints',
    paint: {
      'circle-radius': whenSelected(8, 6),
      'circle-color': ['get', 'color'],
      'circle-stroke-color': '#fff',
      'circle-stroke-width': whenSelected(3, 2),
    },
  },
];

export function WaypointLayer() {
  const map = useMap()!;
  const objects = useObjects((s) => s.objects);
  const selectedId = useObjects((s) => s.selectedId);
  const data = useMemo<FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: objects
        .filter((o): o is Waypoint => o.type === 'waypoint' && o.visible)
        .map((w) => ({
          type: 'Feature',
          properties: { id: w.id, color: w.color, selected: w.id === selectedId },
          geometry: { type: 'Point', coordinates: [w.lon, w.lat] },
        })),
    }),
    [objects, selectedId],
  );
  useGeoJsonLayers(map, 'waypoints', data, WAYPOINT_LAYERS);
  return null;
}
