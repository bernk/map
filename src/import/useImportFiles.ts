import { useCallback } from 'react';
import { IMPORTERS } from './importers';
import { useObjects } from '../model/store';
import { objectsBounds } from '../model/geometry';
import type { MapObject } from '../model/types';
import { useMap } from '../map/MapContext';
import { toast } from '../ui/toasts';

/** Runs files through the matching importers, adds the results, and frames them on the map. */
export function useImportFiles() {
  const map = useMap();
  return useCallback(
    async (files: File[]) => {
      const { addObjects, select } = useObjects.getState();
      const added: MapObject[] = [];
      const unsupported: string[] = [];

      for (const file of files) {
        const importer = IMPORTERS.find((i) => i.accepts(file));
        if (!importer) {
          unsupported.push(file.name);
          continue;
        }
        try {
          const result = await importer.parse(file);
          if (result.objects.length === 0) toast(`${file.name}: nothing to import`, 'warn');
          added.push(...addObjects(result.objects.map((o) => ({ sourceFile: file.name, ...o }))));
          result.warnings?.forEach((w) => toast(`${file.name}: ${w}`, 'warn'));
        } catch (err) {
          toast(`${file.name}: ${err instanceof Error ? err.message : 'import failed'}`, 'error', 8000);
        }
      }

      if (unsupported.length) {
        const names = unsupported.length > 3 ? `${unsupported.length} files` : unsupported.join(', ');
        toast(`Can't import ${names} — that file type isn't supported yet`, 'warn');
      }
      if (added.length) {
        toast(`Imported ${added.length} item${added.length === 1 ? '' : 's'}`, 'success');
        if (added.length === 1) select(added[0].id);
        const b = objectsBounds(added);
        if (map && b) map.fitBounds(b, { padding: 80, maxZoom: 15, duration: 900 });
      }
      return added;
    },
    [map],
  );
}
