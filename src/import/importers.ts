import type { NewMapObject } from '../model/types';
import { gpxImporter } from './gpx';

export interface ImportResult {
  objects: NewMapObject[];
  warnings?: string[];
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

/** Registered importers, tried in order. */
export const IMPORTERS: Importer[] = [gpxImporter];

export const acceptAttribute = () =>
  IMPORTERS.flatMap((i) => [...i.extensions, ...(i.mimeTypes ?? [])]).join(',') || undefined;
