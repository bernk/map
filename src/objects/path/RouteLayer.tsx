import type { AddLayerObject } from 'maplibre-gl';
import { useMap } from '../../map/MapContext';
import { useObjectSource, VISIBLE } from '../../map/objectSource';
import { useHideSelected, usePathItems } from './pathFeatures';

const DRAWN = ['route-casing', 'route-line'];

/** Routes are planned rather than recorded, so they're dashed. */
const LAYERS: AddLayerObject[] = [
  {
    id: 'route-casing',
    type: 'line',
    source: 'routes',
    filter: VISIBLE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#fff', 'line-width': 6, 'line-opacity': 0.85 },
  },
  {
    id: 'route-line',
    type: 'line',
    source: 'routes',
    filter: VISIBLE,
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [2, 1.5] },
  },
  {
    id: 'route-hit',
    type: 'line',
    source: 'routes',
    filter: VISIBLE,
    paint: { 'line-color': '#000', 'line-width': 16, 'line-opacity': 0 },
  },
];

export function RouteLayer() {
  const map = useMap()!;
  const items = usePathItems('route');
  useObjectSource(map, 'routes', LAYERS, items);
  useHideSelected(map, DRAWN);
  return null;
}
