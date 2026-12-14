import type { Map as MLMap } from 'maplibre-gl';
import { importerFor } from './importers';
import { unzipFile, zipFolders } from './zip';
import { existingKey, newKey } from './dedupe';
import { useObjects } from '../model/store';
import { useSelection } from '../model/selection';
import type { MapObject, NewMapObject } from '../model/types';
import type { RestoredLibrary } from '../export/backup';
import { zoomToObjects } from '../map/zoom';
import { useSettings } from '../model/settings';
import { isNarrow } from '../ui/viewport';
import { toast, useToasts } from '../ui/toasts';
import { hasExtension } from './fileUtils';
import { describePath } from '../data/pathData';

/** Lets the page paint and respond between files, without the 4 ms clamp of nested setTimeouts. */
function yieldToPage(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (s?.yield) return s.yield();
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => resolve();
    ch.port2.postMessage(0);
  });
}

interface Job {
  file: File;
  /** What it's called in messages and in `sourceFile`. */
  name: string;
  /** Tags from the folders it was in (inside a zip). */
  tagNames: string[];
}

/** Zips are opened and their entries imported in turn (but not zips inside zips). */
async function expand(files: File[], problems: string[]): Promise<Job[]> {
  const jobs: Job[] = [];
  for (const file of files) {
    if (!hasExtension(file, '.zip', '.kmz')) {
      jobs.push({ file, name: file.name, tagNames: [] });
      continue;
    }
    try {
      const entries = await unzipFile(file);
      const kmz = hasExtension(file, '.kmz');
      let usable = 0;
      for (const e of entries) {
        // Skip nested archives, and files no importer reads (e.g. images and readme files).
        if (hasExtension(e, '.zip', '.kmz') || !importerFor(e)) continue;
        jobs.push({ file: e, name: kmz ? file.name : e.name, tagNames: kmz ? [] : zipFolders(e.name) });
        usable++;
      }
      if (!usable) problems.push(`${file.name} has nothing that can be imported`);
    } catch {
      problems.push(`${file.name} couldn't be opened as a zip file`);
    }
  }
  return jobs;
}

/**
 * Imports files: parses each with its importer (a zip's entries one by one, its folders becoming tags),
 * skips items already in the library, adds the rest as one undo step, and restores any backups. The page
 * stays responsive throughout, with progress shown for big imports.
 */
export async function importFiles(files: File[], map?: MLMap | null): Promise<MapObject[]> {
  const problems: string[] = [];
  const unsupported: string[] = [];
  const jobs = await expand(files, problems);
  const parsed: NewMapObject[] = [];
  const restores: { name: string; lib: RestoredLibrary }[] = [];
  const warnings = new Map<string, number>();
  const big = jobs.length > 5;
  const progress = (i: number) => toast(`Importing ${i.toLocaleString()} of ${jobs.length.toLocaleString()} files…`, 'info', 0, { key: 'import' });
  if (big) progress(0);

  performance.mark('waymark:import-start');
  let last = performance.now();
  for (let i = 0; i < jobs.length; i++) {
    const { file, name, tagNames } = jobs[i];
    const importer = importerFor(file);
    if (!importer) {
      unsupported.push(name);
      continue;
    }
    try {
      const result = await importer.parse(file);
      if (result.restore) restores.push({ name, lib: result.restore });
      else if (result.objects.length === 0 && !result.warnings) problems.push(`${name}: nothing to import`);
      for (const o of result.objects) {
        const tags = [...tagNames, ...(o.tagNames ?? [])];
        // Paths' summaries and previews are computed here, file by file, rather than all at once when adding.
        const described = o.type === 'waypoint' ? undefined : (o.described ?? describePath(o.segments));
        parsed.push({ sourceFile: name, ...o, ...(tags.length ? { tagNames: tags } : {}), ...(described ? { described } : {}) } as NewMapObject);
      }
      for (const w of result.warnings ?? []) warnings.set(`${name}: ${w}`, 1);
    } catch (err) {
      problems.push(`${name}: ${err instanceof Error ? err.message : 'import failed'}`);
    }
    if (performance.now() - last > 30) {
      if (big) progress(i + 1);
      await yieldToPage();
      last = performance.now();
    }
  }
  if (big) dismissKey('import');
  performance.measure('waymark:import-parse', 'waymark:import-start');
  performance.mark('waymark:import-add');

  // Skip what's already in the library, and repeats within this import.
  const seen = new Set(useObjects.getState().objects.map(existingKey));
  const fresh: NewMapObject[] = [];
  for (const o of parsed) {
    const k = newKey(o);
    if (seen.has(k)) continue;
    seen.add(k);
    fresh.push(o);
  }
  const dupes = parsed.length - fresh.length;

  const { addObjects, restore, select } = useObjects.getState();
  const n = jobs.length - unsupported.length;
  const added = fresh.length ? addObjects(fresh, n > 1 ? `Import ${n.toLocaleString()} files` : undefined) : [];
  performance.measure('waymark:import-added', 'waymark:import-add');

  for (const { name, lib } of restores) {
    const r = restore(lib, `Restore backup from ${lib.exportedAt.slice(0, 10)}`);
    const parts = [`${r.added.toLocaleString()} added`, r.updated ? `${r.updated.toLocaleString()} updated` : '', r.unchanged ? `${r.unchanged.toLocaleString()} already here` : ''];
    toast(`Restored ${name}: ${parts.filter(Boolean).join(', ')}`, 'success', 8000);
  }

  for (const p of problems.slice(0, 3)) toast(p, 'error', 8000);
  if (problems.length > 3) toast(`…and ${problems.length - 3} more files couldn't be imported`, 'error', 8000);
  const warnList = [...warnings.keys()];
  for (const w of warnList.slice(0, 3)) toast(w, 'warn', 6000);
  if (warnList.length > 3) toast(`…and ${warnList.length - 3} more warnings`, 'warn', 6000);
  if (unsupported.length) {
    const names = unsupported.length > 3 ? `${unsupported.length} files` : unsupported.join(', ');
    toast(`Can't import ${names}: that file type isn't supported`, 'warn');
  }

  if (added.length || dupes) {
    const skipped = dupes ? ` (skipped ${dupes.toLocaleString()} already in your library)` : '';
    toast(added.length ? `Imported ${added.length.toLocaleString()} item${added.length === 1 ? '' : 's'}${skipped}` : `Nothing new to import${skipped}`, 'success', 6000);
  }
  if (added.length) {
    // Open the obvious item: the only thing imported, or else the only track or route. Otherwise select
    // everything that came in, so it can be tagged or adjusted right away.
    const paths = added.filter((o) => o.type !== 'waypoint');
    const focus = added.length === 1 ? added[0] : paths.length === 1 ? paths[0] : undefined;
    if (focus) {
      select(focus.id);
      if (isNarrow()) useSettings.getState().set({ sidebarOpen: false });
    } else {
      select(null);
      useSelection.getState().set(added.map((o) => o.id));
    }
    if (map) zoomToObjects(map, added, { maxZoom: 15 });
  }
  return added;
}

function dismissKey(key: string) {
  const { toasts, dismiss } = useToasts.getState();
  for (const t of toasts) if ((t as { key?: string }).key === key) dismiss(t.id);
}
