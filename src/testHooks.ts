import type { Map as MLMap } from 'maplibre-gl';
import { flushWrites, getLibrary, history, openLibrary, useObjects } from './model/store';
import { useSettings } from './model/settings';
import { useFilter } from './model/filter';
import { useSelection } from './model/selection';
import { useVisibility } from './model/visibility';
import { importFiles } from './import/importFiles';

/**
 * Handles for end-to-end tests and debugging, as `window.waymark`. Only in development and in the e2e
 * build (`vite build --mode e2e`); production builds leave this module out entirely.
 */
export interface TestHooks {
  useObjects: typeof useObjects;
  useSettings: typeof useSettings;
  history: typeof history;
  flushWrites: typeof flushWrites;
  openLibrary: typeof openLibrary;
  getLibrary: typeof getLibrary;
  useFilter: typeof useFilter;
  useSelection: typeof useSelection;
  useVisibility: typeof useVisibility;
  importFiles: typeof importFiles;
  map?: MLMap;
}

export const hooks: TestHooks = { useObjects, useSettings, history, flushWrites, openLibrary, getLibrary, useFilter, useSelection, useVisibility, importFiles };
(window as unknown as { waymark: TestHooks }).waymark = hooks;
