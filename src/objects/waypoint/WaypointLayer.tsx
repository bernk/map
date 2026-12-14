import { useMemo } from 'react';
import type { AddLayerObject } from 'maplibre-gl';
import { useMap } from '../../map/MapContext';
import { NOTHING, SELECTION_COLOR, useObjectSource, useSelectionFilter, VISIBLE, whenSelected, type SourceItem } from '../../map/objectSource';
import { useObjects } from '../../model/store';
import type { Waypoint } from '../../model/types';
import { isShown, useVisibility } from '../../model/visibility';

// Basic waypoint rendering; the full waypoint feature comes later.

const WAYPOINT_LAYERS: AddLayerObject[] = [
  {
    // Halo under the multi-selected waypoints.
    id: 'waypoint-sel',
    type: 'circle',
    source: 'waypoints',
    filter: NOTHING,
    paint: { 'circle-radius': 12, 'circle-color': SELECTION_COLOR, 'circle-opacity': 0.9 },
  },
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

function waypointItem(w: Waypoint, selected: boolean, visible: boolean): SourceItem {
  const hit = itemCache.get(w);
  if (hit?.selected === selected && hit.item.props.visible === visible) return hit.item;
  let geometry = points.get(w.id);
  if (!geometry || geometry[0] !== w.lon || geometry[1] !== w.lat) points.set(w.id, (geometry = Float64Array.of(w.lon, w.lat)));
  const item = { id: w.id, geometry, props: { id: w.id, color: w.color, visible, selected } };
  itemCache.set(w, { selected, item });
  return item;
}

export function WaypointLayer() {
  const map = useMap()!;
  const objects = useObjects((s) => s.objects);
  const selectedId = useObjects((s) => s.selectedId);
  const filtered = useVisibility((s) => s.filtered);
  const items = useMemo(() => {
    const out: SourceItem[] = [];
    for (const o of objects) if (o.type === 'waypoint') out.push(waypointItem(o, o.id === selectedId, isShown(o, filtered)));
    return out;
  }, [objects, selectedId, filtered]);
  useObjectSource(map, 'waypoints', WAYPOINT_LAYERS, items);
  useSelectionFilter(map, 'waypoint-sel');
  return null;
}
