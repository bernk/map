import { useMemo } from 'react';
import type { AddLayerObject } from 'maplibre-gl';
import { useMap } from '../../map/MapContext';
import { useObjectSource, VISIBLE, whenSelected, type SourceItem } from '../../map/objectSource';
import { useObjects } from '../../model/store';
import type { Waypoint } from '../../model/types';

// Basic waypoint rendering; the full waypoint feature comes later.

const WAYPOINT_LAYERS: AddLayerObject[] = [
  {
    id: 'waypoint-circle',
    type: 'circle',
    source: 'waypoints',
    filter: VISIBLE,
    paint: {
      'circle-radius': whenSelected(8, 6),
      'circle-color': ['get', 'color'],
      'circle-stroke-color': '#fff',
      'circle-stroke-width': whenSelected(3, 2),
    },
  },
];

/** Map items per waypoint, reused while unchanged (see useObjectSource). */
const itemCache = new WeakMap<Waypoint, { selected: boolean; item: SourceItem }>();
const points = new Map<string, Float64Array>();

function waypointItem(w: Waypoint, selected: boolean): SourceItem {
  const hit = itemCache.get(w);
  if (hit?.selected === selected) return hit.item;
  let geometry = points.get(w.id);
  if (!geometry || geometry[0] !== w.lon || geometry[1] !== w.lat) points.set(w.id, (geometry = Float64Array.of(w.lon, w.lat)));
  const item = { id: w.id, geometry, props: { id: w.id, color: w.color, visible: w.visible, selected } };
  itemCache.set(w, { selected, item });
  return item;
}

export function WaypointLayer() {
  const map = useMap()!;
  const objects = useObjects((s) => s.objects);
  const selectedId = useObjects((s) => s.selectedId);
  const items = useMemo(() => {
    const out: SourceItem[] = [];
    for (const o of objects) if (o.type === 'waypoint') out.push(waypointItem(o, o.id === selectedId));
    return out;
  }, [objects, selectedId]);
  useObjectSource(map, 'waypoints', WAYPOINT_LAYERS, items);
  return null;
}
