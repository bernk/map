import type { ComponentType } from 'react';
import { Footprints, MapPin, Route as RouteIcon, type LucideIcon } from 'lucide-react';
import type { MapObject, ObjectType } from '../model/types';
import type { Units } from '../model/settings';

/**
 * Everything type-specific about an object type lives in its module. Each feature
 * (tracks, routes, waypoints, photos) fills in its module rather than touching the app shell.
 */
export interface ObjectModule<T extends MapObject = MapObject> {
  icon: LucideIcon;
  /** One-line summary shown under the name in the sidebar list (e.g. distance, date). */
  summary?: (obj: T, units: Units) => string;
  /** Type-specific section of the detail panel. */
  Detail?: ComponentType<{ obj: T }>;
  /** Draws all objects of this type on the map. Rendered inside <MapView>, after the style loads. */
  MapLayer?: ComponentType;
}

type Modules = { [K in ObjectType]: ObjectModule<Extract<MapObject, { type: K }>> };

export const OBJECT_MODULES: Modules = {
  track: { icon: Footprints },
  route: { icon: RouteIcon },
  waypoint: { icon: MapPin },
};

export function moduleFor<T extends MapObject>(obj: T): ObjectModule<T> {
  return OBJECT_MODULES[obj.type] as unknown as ObjectModule<T>;
}
