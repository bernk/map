import { useEffect, useMemo } from 'react';
import type { FilterSpecification, Map } from 'maplibre-gl';
import { useObjects } from '../../model/store';
import type { PathObject } from '../../model/types';
import { isShown, useVisibility } from '../../model/visibility';
import { VISIBLE, type SourceItem } from '../../map/objectSource';

/** Map items per path, reused while the path is unchanged (see useObjectSource). */
const itemCache = new WeakMap<PathObject, SourceItem>();

function pathItem(o: PathObject, visible: boolean): SourceItem {
  let it = itemCache.get(o);
  if (!it || it.props.visible !== visible)
    itemCache.set(o, (it = { id: o.id, geometry: o.preview, props: { id: o.id, color: o.color, visible } }));
  return it;
}

/**
 * Every path of one type, drawn from its simplified preview (hidden ones too: layers filter on `visible`,
 * which is false for paths hidden individually or by the filter). Selection isn't part of this data (the
 * selected path is drawn on top by PathOverlay).
 */
export function usePathItems(type: PathObject['type']): SourceItem[] {
  const objects = useObjects((s) => s.objects);
  const filtered = useVisibility((s) => s.filtered);
  return useMemo(() => {
    const items: SourceItem[] = [];
    for (const o of objects) if (o.type === type) items.push(pathItem(o, isShown(o, filtered)));
    return items;
  }, [objects, filtered, type]);
}

/**
 * Leaves the selected path out of the drawn (not the clickable) layers: PathOverlay draws it at full
 * resolution, and its simplified copy shouldn't show beside it at high zoom. A filter change doesn't
 * re-process the source's data, so this stays cheap however many paths there are.
 */
export function useHideSelected(map: Map, layerIds: string[]) {
  const selectedId = useObjects((s) => s.selectedId);
  useEffect(() => {
    const filter = (selectedId ? ['all', VISIBLE, ['!=', ['get', 'id'], selectedId]] : VISIBLE) as FilterSpecification;
    for (const id of layerIds) if (map.getLayer(id)) map.setFilter(id, filter);
  }, [map, layerIds, selectedId]);
}
