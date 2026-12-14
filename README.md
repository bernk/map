# Waymark

A browser-based map for inspecting GPS data: tracks, routes, waypoints, and geotagged photos.
Goals and roadmap: [docs/PLAN.md](docs/PLAN.md).

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm test           # unit tests (vitest)
npm run e2e        # end-to-end tests in a real browser (Playwright), desktop and phone layouts
npm run e2e:perf   # the quality bar from docs/PLAN.md, measured on a generated 10× library
```

## Features

- **Base maps**: OpenTopoMap, USGS Topo, Esri World Topo, satellite, OpenStreetMap; hillshade and 3D terrain overlays.
- **Cursor readout** showing coordinates and terrain elevation.
- **Measure tool** (ruler button): click or tap two points for the straight-line distance between them. Drag either
  end to adjust; a third click starts over; Esc exits. Long lines follow the great circle the distance is measured on.
- **Compass** appears only while the map is rotated or tilted; tap it to return to north-up and flat.
- **Import** (button or drag and drop) of GPX, KML/KMZ and GeoJSON files, or zips of them: tracks, routes, and
  waypoints. Folders (in a zip, or KML folders) become tags. Items already in the library are skipped, so importing the
  same export twice doesn't duplicate anything. Hundreds of files at once are fine; progress shows while they're read.
- **Tags**: add them from an item's details or to many items at once; create, rename, recolor, merge and delete them
  in the Tags and filter panel (the sliders button). Renaming a tag to an existing name offers to merge them.
- **Filter** what's on the map: each tag can be shown (only items with a shown tag appear) or hidden (hiding wins), and
  built-in attributes narrow it further: type, date, path length, and source file name. "Showing 312 of 1,480" says
  how much is on the map; items the filter hides are left out of the list (with a way to list them) and say why
  they're hidden. The filter is kept on the device between visits.
- **List**: search names and tags, sort by date added, name, recorded date or length, and optionally list only what's
  in the map view.
- **Multi-select and batch actions**: Cmd/Ctrl-click and Shift-click in the list, Shift-drag a box on the map, the
  Select button (for touch screens), or "Select all". Then tag, untag, recolor, show, hide, zoom to, export or delete
  them all as one undoable step. Esc stops selecting.
- **Export** an item, a selection or the whole library as GPX or GeoJSON (tags and colors included), and **back up**
  the whole library to one file from the settings menu. Restoring a backup adds what's missing and updates what's
  older, never removing anything.
- **Paths** (tracks and routes): stats (distance, elevation gain and loss, high and low points; for tracks also total and
  moving time and moving speed) and an elevation profile under the map. Hover or drag along the profile, or hover the
  path on the map, to see distance, elevation, and for tracks time of day, elapsed time and speed at that spot. Tracks
  can use time instead of distance as the profile's horizontal axis. Arrow keys step along the profile (Shift for bigger steps).
- **Reference point**: click the selected path on the map, or click its profile (tap on touch screens), to set a reference
  point. The readout then shows distance along the path, gain and loss, and for tracks the time, between the reference
  and the scrubber, and highlights that stretch on the map and the profile. Esc or the chip's × clears it.
- **Saved on your device**: everything you import or edit is kept in the browser's database (IndexedDB) and written
  within a moment of each change. No account needed. Data from the first version of the app is carried over automatically.
- **Works offline**: after one visit the app opens and works with no connection (a service worker keeps this version's
  files). Your data is on the device, so everything but map tiles you haven't viewed works as usual; an "Offline" badge
  says when you're offline. New versions download in the background and a message offers to reload into them.
- **Undo and redo** for every edit, including imports and deletes: Cmd/Ctrl-Z, Shift-Cmd-Z or Ctrl-Y, the arrows in the
  sidebar header, or the Undo button on the message after a delete.
- **Terrain elevation fill**: paths without recorded elevation (most GPX routes) are filled in from terrain data,
  densifying long straight legs first so the profile is meaningful.

`samples/skyline-loop-synthetic.gpx` is a made-up hike near Mount Rainier for trying the app: real terrain elevations plus GPS-style noise and a 15-minute stop.

## Layout

| Path | What it holds |
| --- | --- |
| `src/model/` | Data model (`types.ts`), the library store and its edit actions, objects and tags (`store.ts`), undo/redo history (`history.ts`), the filter and its rules (`filter.ts`), what the filter currently hides (`visibility.ts`), the multi-selection (`selection.ts`), UI settings persisted to localStorage (`settings.ts`), formatting and geometry helpers |
| `src/data/` | The on-device database (`db.ts`): object records, path points stored by column, batched writes, cross-tab updates; migration from the first version (`migrate.ts`); path summaries, map previews and point encoding (`pathData.ts`); on-demand point loading (`points.ts`) |
| `src/map/` | MapLibre map (`MapView.tsx`), basemap catalogue (`basemaps.ts`), layer picker, coordinate/elevation readout, DEM elevation sampler (`dem.ts`) |
| `src/tools/` | Map tools that take over clicks (`tool.ts`), the measure tool |
| `src/ui/` | Toasts, undo/redo commands and shortcuts, the storage warning banner, offline badge, service worker registration and update prompt (`appUpdate.ts`) |
| `e2e/` | End-to-end tests (Playwright) and their fixtures; `library.ts` generates the 10× test library, `perf.spec.ts` measures the quality bar |
| `build/` | Build plugins: the service worker generator (`serviceWorker.ts`) and its template (`sw.js`) |
| `src/sidebar/` | Saved-items list (windowed; sorting in `listOrder.ts`), object detail panel, tag picker, tags and filter panel, batch action bar, export menu, settings menu |
| `src/import/` | Importer registry (`importers.ts`) and importers (GPX, KML, GeoJSON, zip, backups), the import pipeline (`importFiles.ts`: zips, progress, duplicate skipping), drag-and-drop target |
| `src/export/` | GPX and GeoJSON writers (`writers.ts`), the backup format (`backup.ts`), downloads (`exportFiles.ts`) |
| `src/objects/registry.tsx` | Per-type modules: icon, list summary, detail section, map layer, bottom panel |
| `src/objects/path/` | Path stats (`profile.ts`), terrain elevation fill (`terrain.ts`), scrub/reference cursor (`cursor.ts`), track and route layers, selected-path overlay, detail stats, elevation profile panel |
| `src/objects/waypoint/` | Waypoint map layer |

## Adding an object feature

Each object type plugs in without touching the shell:

1. **Importer**: push an `Importer` into `IMPORTERS` in `src/import/importers.ts`. It turns a `File` into `NewMapObject`s.
2. **Map layer**: set `MapLayer` on the type's module in `src/objects/registry.tsx`. Use `useMap()` to add sources and layers, and add them above `TOP_BASE_LAYER`.
3. **Detail panel**: set `Detail` (and optionally `summary`) on the same module.
4. **Bottom panel** (optional): set `BottomPanel`; it shows under the map while an object of that type is selected.
5. **Clickable on the map**: add the layer id that should respond to clicks to `HIT_LAYERS` in `src/map/MapSelection.tsx`.

## Notes

- Basemaps are third-party raster tiles (OpenTopoMap, USGS, Esri, OSM). Check each provider's usage policy before deploying publicly.
- Elevation (hillshade, 3D terrain, cursor readout) comes from AWS Terrain Tiles (Terrarium encoding).
- Track stats are tuned for noisy GPS: elevation changes under 5 m are ignored when summing gain and loss, and
  "moving" means net movement faster than 0.2 m/s over a ±30 s window, so GPS drift while you're stopped isn't counted.
- Times are shown in the browser's time zone, not the time zone where the track was recorded.
- MapLibre 6 can't find its web worker once Vite bundles it, so `src/map/setupMaplibre.ts` sets the worker URL explicitly.
