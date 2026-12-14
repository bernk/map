import type { ListSort } from '../model/settings';
import { objectDate } from '../model/filter';
import { isPath, type MapObject } from '../model/types';

/**
 * Sort keys, computed once per object version: sorting thousands of items by comparing strings with
 * Intl.Collator on every edit would take too long.
 */
const nameKeys = new WeakMap<MapObject, string>();
/** Lowercase, accents folded, numbers zero-padded so "Track 9" sorts before "Track 10". */
export function nameKey(o: MapObject): string {
  let k = nameKeys.get(o);
  if (k === undefined) {
    k = o.name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/\d+/g, (n) => n.padStart(12, '0'));
    nameKeys.set(o, k);
  }
  return k;
}

const byName = (a: MapObject, b: MapObject) => {
  const x = nameKey(a), y = nameKey(b);
  return x < y ? -1 : x > y ? 1 : 0;
};
const lengthOf = (o: MapObject) => (isPath(o) ? o.summary.distance : -1);

/** Objects in list order. `objects` is in creation order (oldest first) and isn't modified. */
export function sortObjects(objects: MapObject[], sort: ListSort): MapObject[] {
  switch (sort) {
    case 'added':
      return [...objects].reverse();
    case 'name':
      return [...objects].sort(byName);
    case 'date':
      return [...objects].sort((a, b) => objectDate(b) - objectDate(a) || byName(a, b));
    case 'length':
      return [...objects].sort((a, b) => lengthOf(b) - lengthOf(a) || byName(a, b));
  }
}

export const SORT_LABELS: Record<ListSort, string> = {
  added: 'Recently added',
  name: 'Name',
  date: 'Date (newest first)',
  length: 'Length (longest first)',
};
