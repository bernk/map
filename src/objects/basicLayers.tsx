import { useMemo } from 'react';
import type { AddLayerObject } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { useMap } from '../map/MapContext';
import { useGeoJsonLayers, whenSelected } from '../map/useGeoJsonLayers';
import { useObjects } from '../model/store';
import type { Route, Waypoint } from '../model/types';

// Basic rendering for routes and waypoints imported alongside tracks. Their full features come later.

const ROUTE_LAYERS: AddLayerObject[] = [
  {
    id: 'route-casing',
    type: 'line',
    source: 'routes',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#fff', 'line-width': whenSelected(8, 6), 'line-opacity': 0.85 },
  },
  {
    id: 'route-line',
    type: 'line',
    source: 'routes',
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': whenSelected(4.5, 3), 'line-dasharray': [2, 1.5] },
  },
  {
    id: 'route-hit',
    type: 'line',
    source: 'routes',
    paint: { 'line-color': '#000', 'line-width': 16, 'line-opacity': 0 },
  },
];

export function RouteLayer() {
  const map = useMap()!;
  const objects = useObjects((s) => s.objects);
  const selectedId = useObjects((s) => s.selectedId);
  const data = useMemo<FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: objects
        .filter((o): o is Route => o.type === 'route' && o.visible)
        .map((r) => ({
          type: 'Feature',
          properties: { id: r.id, color: r.color, selected: r.id === selectedId },
          geometry: { type: 'LineString', coordinates: r.points.map((p) => [p.lon, p.lat]) },
        })),
    }),
    [objects, selectedId],
  );
  useGeoJsonLayers(map, 'routes', data, ROUTE_LAYERS);
  return null;
}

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
