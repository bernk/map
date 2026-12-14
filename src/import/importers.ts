import type { NewMapObject } from '../model/types';
import type { RestoredLibrary } from '../export/backup';
import { gpxImporter } from './gpx';
import { kmlImporter } from './kml';
import { geoJsonImporter } from './geojson';
import { backupImporter } from './backupImporter';
import { zipImporter } from './zip';

export interface ImportResult {
  objects: NewMapObject[];
  warnings?: string[];
  /** A backup to restore, instead of objects to add. */
  restore?: RestoredLibrary;
}

export interface Importer {
  label: string;
  /** Lowercase extensions including the dot, e.g. ".gpx". Used for the file picker filter. */
  extensions: string[];
  /** MIME types to accept in the file picker, e.g. "image/jpeg". */
  mimeTypes?: string[];
  accepts: (file: File) => boolean;
  parse: (file: File) => Promise<ImportResult>;
}

/** Registered importers, tried in order (backups before GeoJSON: both can be .json). */
export const IMPORTERS: Importer[] = [gpxImporter, kmlImporter, backupImporter, geoJsonImporter, zipImporter];

export const importerFor = (file: File) => IMPORTERS.find((i) => i.accepts(file));

export const acceptAttribute = () =>
  IMPORTERS.flatMap((i) => [...i.extensions, ...(i.mimeTypes ?? [])]).join(',') || undefined;
