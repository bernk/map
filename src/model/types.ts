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
  /** Ids of the tags this object carries. */
  tags: string[];
  createdAt: number;
  /** Last change to any field, epoch ms. */
  updatedAt: number;
  notes?: string;
  /** Name of the file this object was imported from. */
  sourceFile?: string;
}

export interface Waypoint extends BaseObject, GeoPoint {
  type: 'waypoint';
}

/** [west, south, east, north] */
export type BBox = [number, number, number, number];

/**
 * What the app needs to know about a path without loading its points: enough to list, sort, filter and
 * frame it. Computed once when the path is stored; points never change after that.
 */
export interface PathSummary {
  bbox: BBox;
  pointCount: number;
  segmentCount: number;
  /** Meters. */
  distance: number;
  /** Recorded climb and descent, in meters (paths with elevation only). */
  gain?: number;
  loss?: number;
  /** First and last recorded times, epoch ms (paths with times only). */
  start?: number;
  end?: number;
  movingTime?: number;
  minEle?: number;
  maxEle?: number;
}

interface PathBase extends BaseObject {
  summary: PathSummary;
  /**
   * A simplified copy of the line, for drawing every path on the map at once: one flat
   * [lon, lat, lon, lat, …] array per segment. The full points are loaded on demand (see usePathPoints).
   */
  preview: Float64Array[];
}

/** A recorded path. Its points come in segments: continuous runs (GPX <trkseg>). */
export interface Track extends PathBase {
  type: 'track';
}

/** A planned path (always one segment). */
export interface Route extends PathBase {
  type: 'route';
}

export type MapObject = Waypoint | Track | Route;

/** Tracks and routes: anything with a line and an elevation profile. */
export type PathObject = Track | Route;
export const isPath = (o: MapObject): o is PathObject => o.type === 'track' || o.type === 'route';

/** A path's full geometry: segments of points. */
export type Segments = GeoPoint[][];

/** Fields the store fills in when an object is created. */
type Generated = 'id' | 'createdAt' | 'updatedAt' | 'visible' | 'color' | 'tags';
type Optional = Partial<Pick<BaseObject, 'visible' | 'color' | 'tags'>> & {
  /** Tags by name (e.g. the folder an item came from): existing tags are used, missing ones created. */
  tagNames?: string[];
};

/**
 * Input shape for creating objects (e.g. from an importer). Paths come with their full points, and may
 * come with their summary and preview already computed from them (e.g. while a long import yields to the
 * page between files), which saves computing them when they're added.
 */
type PathInput = Optional & { segments: Segments; described?: Pick<PathBase, 'summary' | 'preview'> };
export type NewMapObject =
  | (Omit<Waypoint, Generated> & Optional)
  | (Omit<Track, Generated | 'summary' | 'preview'> & PathInput)
  | (Omit<Route, Generated | 'summary' | 'preview'> & PathInput);

export interface Tag {
  id: string;
  name: string;
  color?: string;
  createdAt: number;
  updatedAt: number;
}

export const TYPE_LABELS: Record<ObjectType, { singular: string; plural: string }> = {
  track: { singular: 'Track', plural: 'Tracks' },
  route: { singular: 'Route', plural: 'Routes' },
  waypoint: { singular: 'Waypoint', plural: 'Waypoints' },
};

export const OBJECT_TYPES: ObjectType[] = ['track', 'route', 'waypoint'];

export const PALETTE = ['#e8590c', '#1c7ed6', '#d6336c', '#2f9e44', '#7048e8', '#f59f00', '#0c8599', '#495057'];

/** The library's natural order: oldest first. Ties (e.g. objects migrated from one import) go by id. */
export const byCreation = (a: { id: string; createdAt: number }, b: { id: string; createdAt: number }) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
