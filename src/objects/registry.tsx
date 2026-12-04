import type { ComponentType } from 'react';
import { Footprints, MapPin, Route as RouteIcon, type LucideIcon } from 'lucide-react';
import type { MapObject, ObjectType } from '../model/types';
import type { Units } from '../model/settings';
import { TrackLayer } from './track/TrackLayer';
import { TrackDetail, trackSummary } from './track/TrackDetail';
import { ElevationPanel } from './track/ElevationPanel';
import { RouteLayer, WaypointLayer } from './basicLayers';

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
  /** Panel shown under the map while an object of this type is selected (e.g. elevation profile). */
  BottomPanel?: ComponentType<{ obj: T }>;
}

type Modules = { [K in ObjectType]: ObjectModule<Extract<MapObject, { type: K }>> };

export const OBJECT_MODULES: Modules = {
  track: { icon: Footprints, summary: trackSummary, Detail: TrackDetail, MapLayer: TrackLayer, BottomPanel: ElevationPanel },
  route: { icon: RouteIcon, MapLayer: RouteLayer },
  waypoint: { icon: MapPin, MapLayer: WaypointLayer },
};

/** Map layers are drawn in this order, so later types sit on top. */
export const LAYER_ORDER: ObjectType[] = ['route', 'track', 'waypoint'];

export function moduleFor<T extends MapObject>(obj: T): ObjectModule<T> {
  return OBJECT_MODULES[obj.type] as unknown as ObjectModule<T>;
}
