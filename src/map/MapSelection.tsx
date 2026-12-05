import { useEffect } from 'react';
import type { Map as MLMap } from 'maplibre-gl';
import { useMap } from './MapContext';
import { useObjects } from '../model/store';
import { toolActive } from '../tools/tool';

/**
 * Layers that can be clicked to select an object, topmost first. Each feature
 * in them carries the object's id in its `id` property.
 */
export const HIT_LAYERS = ['waypoint-circle', 'route-hit', 'track-hit'];

/** Id of the topmost selectable object at a screen point, if any. */
export function hitObjectId(map: MLMap, point: { x: number; y: number }): string | undefined {
  const pad = 4;
  const layers = HIT_LAYERS.filter((id) => map.getLayer(id));
  const features = map.queryRenderedFeatures(
    [
      [point.x - pad, point.y - pad],
      [point.x + pad, point.y + pad],
    ],
    { layers },
  );
  features.sort((a, b) => HIT_LAYERS.indexOf(a.layer.id) - HIT_LAYERS.indexOf(b.layer.id));
  return features[0]?.properties?.id as string | undefined;
}

/**
 * One click handler for all object types, so overlapping objects resolve to the topmost one.
 * Clicks on the already-selected object are left to that object's own overlay (e.g. a path's reference point).
 */
export function MapSelection() {
  const map = useMap()!;
  useEffect(() => {
    const onClick = (e: { point: { x: number; y: number } }) => {
      if (toolActive()) return;
      const id = hitObjectId(map, e.point);
      const { selectedId, select } = useObjects.getState();
      if (id && id !== selectedId) select(id);
    };
    const onMove = (e: { point: { x: number; y: number } }) => {
      map.getCanvas().style.cursor = !toolActive() && hitObjectId(map, e.point) ? 'pointer' : '';
    };
    map.on('click', onClick);
    map.on('mousemove', onMove);
    return () => {
      map.off('click', onClick);
      map.off('mousemove', onMove);
    };
  }, [map]);
  return null;
}
