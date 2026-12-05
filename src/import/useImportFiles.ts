import { useCallback } from 'react';
import { IMPORTERS } from './importers';
import { useObjects } from '../model/store';
import type { MapObject, NewMapObject } from '../model/types';
import { useMap } from '../map/MapContext';
import { zoomToObjects } from '../map/zoom';
import { useSettings } from '../model/settings';
import { isNarrow } from '../ui/viewport';
import { toast } from '../ui/toasts';

/** Runs files through the matching importers, adds the results, and frames them on the map. */
export function useImportFiles() {
  const map = useMap();
  return useCallback(
    async (files: File[]) => {
      const { addObjects, select } = useObjects.getState();
      const parsed: NewMapObject[] = [];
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
          parsed.push(...result.objects.map((o) => ({ sourceFile: file.name, ...o })));
          result.warnings?.forEach((w) => toast(`${file.name}: ${w}`, 'warn'));
        } catch (err) {
          toast(`${file.name}: ${err instanceof Error ? err.message : 'import failed'}`, 'error', 8000);
        }
      }

      // Everything from one import is added at once, so it's one undo step.
      const n = files.length - unsupported.length;
      const added: MapObject[] = parsed.length
        ? addObjects(parsed, n > 1 ? `Import ${n} files` : undefined)
        : [];

      if (unsupported.length) {
        const names = unsupported.length > 3 ? `${unsupported.length} files` : unsupported.join(', ');
        toast(`Can't import ${names} — that file type isn't supported yet`, 'warn');
      }
      if (added.length) {
        toast(`Imported ${added.length} item${added.length === 1 ? '' : 's'}`, 'success');
        // Open the obvious item: the only thing imported, or else the only track or route.
        const paths = added.filter((o) => o.type !== 'waypoint');
        const focus = added.length === 1 ? added[0] : paths.length === 1 ? paths[0] : undefined;
        if (focus) select(focus.id);
        if (isNarrow()) useSettings.getState().set({ sidebarOpen: false });
        if (map) zoomToObjects(map, added, { maxZoom: 15 });
      }
      return added;
    },
    [map],
  );
}
