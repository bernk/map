import { isPath, type MapObject, type NewMapObject } from '../model/types';

/**
 * Identity of an imported item, for skipping what's already in the library (e.g. when the same export is
 * imported twice). Same type and name, and the same position (waypoints) or the same first point, point
 * count and start time (paths).
 */
const r6 = (x: number) => x.toFixed(6);

export function existingKey(o: MapObject): string {
  if (!isPath(o)) return `w|${o.name}|${r6(o.lat)}|${r6(o.lon)}`;
  const first = o.preview[0];
  return `${o.type}|${o.name}|${o.summary.pointCount}|${o.summary.start ?? ''}|${first ? `${r6(first[1])}|${r6(first[0])}` : ''}`;
}

export function newKey(o: NewMapObject): string {
  if (o.type === 'waypoint') return `w|${o.name}|${r6(o.lat)}|${r6(o.lon)}`;
  const count = o.segments.reduce((n, s) => n + s.length, 0);
  const first = o.segments.find((s) => s.length)?.[0];
  const start = o.segments.flat().find((p) => p.time !== undefined)?.time;
  return `${o.type}|${o.name}|${count}|${start ?? ''}|${first ? `${r6(first.lat)}|${r6(first.lon)}` : ''}`;
}
