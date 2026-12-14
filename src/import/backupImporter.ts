import { gunzip, readBackup } from '../export/backup';
import type { Importer } from './importers';
import { hasExtension } from './fileUtils';

/** Our own backup files (see export/backup.ts): gzipped JSON, or plain JSON if someone unzipped it. */
export const backupImporter: Importer = {
  label: 'Waymark backup',
  extensions: ['.gz'],
  accepts: (f) => hasExtension(f, '.json.gz', '.gz') || (hasExtension(f, '.json') && /backup/i.test(f.name)),
  parse: async (f) => {
    const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
    const gzipped = head[0] === 0x1f && head[1] === 0x8b;
    const text = gzipped ? await gunzip(f) : await f.text();
    return { objects: [], restore: readBackup(text) };
  },
};
