import type { AddLayerObject } from 'maplibre-gl';
import { useMap } from '../../map/MapContext';
import { useGeoJsonLayers } from '../../map/useGeoJsonLayers';
import { useHideSelected, usePathFeatures } from './pathFeatures';

const DRAWN = ['route-casing', 'route-line'];

/** Routes are planned rather than recorded, so they're dashed. */
const LAYERS: AddLayerObject[] = [
  {
    id: 'route-casing',
    type: 'line',
    source: 'routes',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#fff', 'line-width': 6, 'line-opacity': 0.85 },
  },
  {
    id: 'route-line',
    type: 'line',
    source: 'routes',
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [2, 1.5] },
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
  const data = usePathFeatures('route');
  useGeoJsonLayers(map, 'routes', data, LAYERS);
  useHideSelected(map, DRAWN);
  return null;
}
