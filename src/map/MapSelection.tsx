import { useEffect } from 'react';
import { useMap } from './MapContext';
import { useObjects } from '../model/store';

/**
 * Layers that can be clicked to select an object, topmost first. Each feature
 * in them carries the object's id in its `id` property.
 */
export const HIT_LAYERS = ['waypoint-circle', 'route-hit', 'track-hit'];

/** One click handler for all object types, so overlapping objects resolve to the topmost one. */
export function MapSelection() {
  const map = useMap()!;
  useEffect(() => {
    const layers = () => HIT_LAYERS.filter((id) => map.getLayer(id));
    const hitAt = (point: { x: number; y: number }) => {
      const pad = 4;
      const features = map.queryRenderedFeatures(
        [
          [point.x - pad, point.y - pad],
          [point.x + pad, point.y + pad],
        ],
        { layers: layers() },
      );
      // queryRenderedFeatures returns topmost layer first; order by our priority to be safe.
      features.sort((a, b) => HIT_LAYERS.indexOf(a.layer.id) - HIT_LAYERS.indexOf(b.layer.id));
      return features[0]?.properties?.id as string | undefined;
    };
    const onClick = (e: { point: { x: number; y: number } }) => {
      const id = hitAt(e.point);
      if (id) useObjects.getState().select(id);
    };
    const onMove = (e: { point: { x: number; y: number } }) => {
      map.getCanvas().style.cursor = hitAt(e.point) ? 'pointer' : '';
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
