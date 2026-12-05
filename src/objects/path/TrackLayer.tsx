import type { AddLayerObject } from 'maplibre-gl';
import { useMap } from '../../map/MapContext';
import { useObjectSource, VISIBLE } from '../../map/objectSource';
import { useHideSelected, usePathItems } from './pathFeatures';

const DRAWN = ['track-casing', 'track-line'];

const LAYERS: AddLayerObject[] = [
  {
    id: 'track-casing',
    type: 'line',
    source: 'tracks',
    filter: VISIBLE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': 0.9 },
  },
  {
    id: 'track-line',
    type: 'line',
    source: 'tracks',
    filter: VISIBLE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 3.5 },
  },
  {
    // Invisible wide line: easier to click and hover than the drawn one.
    id: 'track-hit',
    type: 'line',
    source: 'tracks',
    filter: VISIBLE,
    paint: { 'line-color': '#000', 'line-width': 16, 'line-opacity': 0 },
  },
];

export function TrackLayer() {
  const map = useMap()!;
  const items = usePathItems('track');
  useObjectSource(map, 'tracks', LAYERS, items);
  useHideSelected(map, DRAWN);
  return null;
}
