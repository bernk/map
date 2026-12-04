# Waymark

A browser-based map for inspecting GPS data: tracks, routes, waypoints, and geotagged photos.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
```

## Layout

| Path | What it holds |
| --- | --- |
| `src/model/` | Data model (`types.ts`), object store persisted to IndexedDB (`store.ts`), UI settings persisted to localStorage (`settings.ts`), formatting and geometry helpers |
| `src/map/` | MapLibre map (`MapView.tsx`), basemap catalogue (`basemaps.ts`), layer picker, coordinate/elevation readout, DEM elevation sampler (`dem.ts`) |
| `src/sidebar/` | Saved-items list, object detail panel, settings menu |
| `src/import/` | Importer registry (`importers.ts`), import hook, drag-and-drop target |
| `src/objects/registry.tsx` | Per-type modules: icon, list summary, detail section, map layer |

## Adding an object feature

Each object type plugs in without touching the shell:

1. **Importer**: push an `Importer` into `IMPORTERS` in `src/import/importers.ts`. It turns a `File` into `NewMapObject`s.
2. **Map layer**: set `MapLayer` on the type's module in `src/objects/registry.tsx`. Use `useMap()` to add sources and layers, and add them above `TOP_BASE_LAYER`.
3. **Detail panel**: set `Detail` (and optionally `summary`) on the same module.

The bottom of `<main>` in `App.tsx` is reserved for a bottom panel such as a track's elevation profile.

## Notes

- Basemaps are third-party raster tiles (OpenTopoMap, USGS, Esri, OSM). Check each provider's usage policy before deploying publicly.
- Elevation (hillshade, 3D terrain, cursor readout) comes from AWS Terrain Tiles (Terrarium encoding).
- MapLibre 6 can't find its web worker once Vite bundles it, so `src/map/setupMaplibre.ts` sets the worker URL explicitly.
