import type { Map as MLMap } from 'maplibre-gl';
import { objectsBounds } from '../model/geometry';
import type { MapObject } from '../model/types';

/** Frames objects on the map; a single point gets a sensible zoom instead of zooming all the way in. */
export function zoomToObjects(map: MLMap, objs: MapObject[], opts: { maxZoom?: number; duration?: number } = {}) {
  const b = objectsBounds(objs);
  if (!b) return;
  const { maxZoom = 16, duration = 900 } = opts;
  // Wait a frame: selecting an object can open the bottom panel, which shrinks the map.
  requestAnimationFrame(() => {
    map.resize();
    if (b[0][0] === b[1][0] && b[0][1] === b[1][1]) {
      map.flyTo({ center: b[0], zoom: Math.max(map.getZoom(), Math.min(14, maxZoom)), duration });
    } else {
      map.fitBounds(b, { padding: 70, maxZoom, duration });
    }
  });
}
