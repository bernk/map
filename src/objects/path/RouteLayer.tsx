import type { AddLayerObject } from 'maplibre-gl';
import { useMap } from '../../map/MapContext';
import { NOTHING, SELECTION_COLOR, useObjectSource, useSelectionFilter, VISIBLE } from '../../map/objectSource';
import { useHideSelected, usePathItems } from './pathFeatures';

const DRAWN = ['route-casing', 'route-line'];

/** Routes are planned rather than recorded, so they're dashed. */
const LAYERS: AddLayerObject[] = [
  {
    // Halo under the multi-selected routes.
    id: 'route-sel',
    type: 'line',
    source: 'routes',
    filter: NOTHING,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': SELECTION_COLOR, 'line-width': 13, 'line-opacity': 0.85 },
  },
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
  useSelectionFilter(map, 'route-sel');
  return null;
}
