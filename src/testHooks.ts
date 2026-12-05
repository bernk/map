import type { Map as MLMap } from 'maplibre-gl';
import { flushWrites, getLibrary, history, openLibrary, useObjects } from './model/store';
import { useSettings } from './model/settings';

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
  map?: MLMap;
}

export const hooks: TestHooks = { useObjects, useSettings, history, flushWrites, openLibrary, getLibrary };
(window as unknown as { waymark: TestHooks }).waymark = hooks;
