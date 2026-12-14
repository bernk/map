import { unzip, type Unzipped } from 'fflate';
import type { Importer, ImportResult } from './importers';
import { hasExtension } from './fileUtils';

/**
 * Zip archives of GPX, KML and GeoJSON files (and KMZ, which is a zipped KML). Each folder inside the
 * archive becomes a tag on what's in it. The entries are handed to the other importers.
 */
export async function unzipFile(f: File): Promise<File[]> {
  const bytes = new Uint8Array(await f.arrayBuffer());
  const entries = await new Promise<Unzipped>((resolve, reject) => unzip(bytes, (err, data) => (err ? reject(err) : resolve(data))));
  return Object.entries(entries)
    .filter(([path, data]) => !path.endsWith('/') && data.length > 0 && !/(^|\/)(__MACOSX|\.)/.test(path))
    .map(([path, data]) => new File([data as BlobPart], path));
}

/** Folder names of a path inside an archive, e.g. "Trips/2024/day1.gpx" → ["Trips", "2024"]. */
export const zipFolders = (path: string) => path.split('/').slice(0, -1).filter(Boolean);

export const zipImporter: Importer = {
  label: 'Zip',
  extensions: ['.zip', '.kmz'],
  accepts: (f) => hasExtension(f, '.zip', '.kmz'),
  // Expanded by the import pipeline (see useImportFiles), which imports each entry in turn.
  parse: async (): Promise<ImportResult> => ({ objects: [] }),
};
