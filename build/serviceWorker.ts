import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Emits `sw.js`: the service worker that lets the app open with no connection. It precaches every file
 * of this build (plus the public folder), and its cache name includes a hash of them, so each deploy
 * installs as a new version alongside the old one until the app switches over.
 */
export function serviceWorker(): Plugin {
  let publicDir = '';
  let root = '';
  return {
    name: 'waymark-service-worker',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
      root = config.root;
    },
    generateBundle(_, bundle) {
      const files = [
        ...Object.keys(bundle).filter((f) => !f.endsWith('.map')),
        ...readdirSync(publicDir).filter((f) => f !== 'CNAME'),
      ].sort();
      const hash = createHash('sha256');
      for (const f of files) {
        const item = bundle[f];
        hash.update(f);
        if (item?.type === 'chunk') hash.update(item.code);
        else if (item?.type === 'asset') hash.update(item.source);
      }
      const version = hash.digest('hex').slice(0, 12);
      const source = readFileSync(resolve(root, 'build/sw.js'), 'utf8')
        .replace('__VERSION__', version)
        .replace("['__PRECACHE__']", JSON.stringify(files.map((f) => `./${f}`)));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}
