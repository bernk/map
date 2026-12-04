# Waymark

A browser-based map for inspecting GPS data: tracks, routes, waypoints, and geotagged photos.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm test           # unit tests (vitest)
```

## Features

- **Base maps**: OpenTopoMap, USGS Topo, Esri World Topo, satellite, OpenStreetMap; hillshade and 3D terrain overlays.
- **Cursor readout** showing coordinates and terrain elevation.
- **GPX import** (button or drag and drop) of tracks, routes, and waypoints.
- **Tracks**: stats (distance, total and moving time, moving speed, elevation gain and loss, high and low points) and an
  elevation profile under the map. Hover or drag along the profile, or along the track on the map, to see distance,
  elevation, time of day, elapsed time and speed at that spot. The profile can use distance or time as its horizontal axis.
  Arrow keys step along it (Shift for bigger steps).

`samples/skyline-loop-synthetic.gpx` is a made-up hike near Mount Rainier for trying the app: real terrain elevations plus GPS-style noise and a 15-minute stop.

## Layout

| Path | What it holds |
| --- | --- |
| `src/model/` | Data model (`types.ts`), object store persisted to IndexedDB (`store.ts`), UI settings persisted to localStorage (`settings.ts`), formatting and geometry helpers |
| `src/map/` | MapLibre map (`MapView.tsx`), basemap catalogue (`basemaps.ts`), layer picker, coordinate/elevation readout, DEM elevation sampler (`dem.ts`) |
| `src/sidebar/` | Saved-items list, object detail panel, settings menu |
| `src/import/` | Importer registry (`importers.ts`), import hook, drag-and-drop target |
| `src/objects/registry.tsx` | Per-type modules: icon, list summary, detail section, map layer, bottom panel |
| `src/objects/track/` | Track stats (`profile.ts`), map layer and scrub marker, detail stats, elevation profile panel |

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
