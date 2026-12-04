import type { NewMapObject } from '../model/types';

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

/** Registered importers. GPX, KML, GeoJSON, and photo importers get added here. */
export const IMPORTERS: Importer[] = [];

export const acceptAttribute = () =>
  IMPORTERS.flatMap((i) => [...i.extensions, ...(i.mimeTypes ?? [])]).join(',') || undefined;

export const hasExtension = (file: File, ...exts: string[]) =>
  exts.some((e) => file.name.toLowerCase().endsWith(e));
