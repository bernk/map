import { useMemo } from 'react';
import type { AddLayerObject } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { useMap } from '../../map/MapContext';
import { useGeoJsonLayers, whenSelected } from '../../map/useGeoJsonLayers';
import { useObjects } from '../../model/store';
import type { Track } from '../../model/types';

const LAYERS: AddLayerObject[] = [
  {
    id: 'track-casing',
    type: 'line',
    source: 'tracks',
    layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': whenSelected(1, 0) },
    paint: { 'line-color': '#ffffff', 'line-width': whenSelected(9, 6), 'line-opacity': 0.9 },
  },
  {
    id: 'track-line',
    type: 'line',
    source: 'tracks',
    layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': whenSelected(1, 0) },
    paint: { 'line-color': ['get', 'color'], 'line-width': whenSelected(5, 3.5) },
  },
  {
    // Invisible wide line: easier to click and hover than the drawn one.
    id: 'track-hit',
    type: 'line',
    source: 'tracks',
    paint: { 'line-color': '#000', 'line-width': 16, 'line-opacity': 0 },
  },
];

export function TrackLayer() {
  const map = useMap()!;
  const objects = useObjects((s) => s.objects);
  const selectedId = useObjects((s) => s.selectedId);
  const data = useMemo<FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: objects
        .filter((o): o is Track => o.type === 'track' && o.visible)
        .map((t) => ({
          type: 'Feature',
          properties: { id: t.id, color: t.color, selected: t.id === selectedId },
          geometry: { type: 'MultiLineString', coordinates: t.segments.map((s) => s.map((p) => [p.lon, p.lat])) },
        })),
    }),
    [objects, selectedId],
  );
  useGeoJsonLayers(map, 'tracks', data, LAYERS);
  return null;
}
