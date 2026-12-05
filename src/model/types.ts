/**
 * Core data model. Every user-imported thing on the map is a MapObject.
 * Photos will become waypoints carrying image attachments (added with the photo feature).
 */
export type ObjectType = 'track' | 'route' | 'waypoint';

export interface GeoPoint {
  lat: number;
  lon: number;
  /** Elevation in meters. */
  ele?: number;
  /** Epoch milliseconds. */
  time?: number;
}

interface BaseObject {
  id: string;
  type: ObjectType;
  name: string;
  visible: boolean;
  color: string;
  createdAt: number;
  notes?: string;
  /** Name of the file this object was imported from. */
  sourceFile?: string;
}

export interface Waypoint extends BaseObject, GeoPoint {
  type: 'waypoint';
}

/** A recorded path. Each segment is a continuous run of points (GPX <trkseg>). */
export interface Track extends BaseObject {
  type: 'track';
  segments: GeoPoint[][];
}

/** A planned path. */
export interface Route extends BaseObject {
  type: 'route';
  points: GeoPoint[];
}

export type MapObject = Waypoint | Track | Route;

/** Tracks and routes: anything with a line and an elevation profile. */
export type PathObject = Track | Route;
export const isPath = (o: MapObject): o is PathObject => o.type === 'track' || o.type === 'route';

/** A path's geometry as segments (a route is a single segment). */
export const pathSegments = (o: PathObject): GeoPoint[][] => (o.type === 'track' ? o.segments : [o.points]);

/** Input shape for creating objects; ids, colors etc. are filled in by the store. */
export type NewMapObject = MapObject extends infer T
  ? T extends MapObject
    ? Omit<T, 'id' | 'createdAt' | 'visible' | 'color'> & Partial<Pick<T, 'visible' | 'color'>>
    : never
  : never;

export const TYPE_LABELS: Record<ObjectType, { singular: string; plural: string }> = {
  track: { singular: 'Track', plural: 'Tracks' },
  route: { singular: 'Route', plural: 'Routes' },
  waypoint: { singular: 'Waypoint', plural: 'Waypoints' },
};

export const OBJECT_TYPES: ObjectType[] = ['track', 'route', 'waypoint'];

export const PALETTE = ['#e8590c', '#1c7ed6', '#d6336c', '#2f9e44', '#7048e8', '#f59f00', '#0c8599', '#495057'];
