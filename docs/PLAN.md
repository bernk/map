# Plan

A map app for managing and inspecting GPS data: waypoints, tracks, routes, and photos. Web app first, then a native
iOS app, with optional sync between them.

## Goals

1. **Excellent UX.** Smooth and responsive at all times. No interaction should stutter, even with a large library.
2. **Reliable.** No lost data, ever. Every edit is saved durably and can be undone.
3. **Works offline.** The app, your data, and downloaded map regions all work with no connection. Offline is the
   normal case in the field, not an edge case.
4. **No login to use it.** The map and everything you've loaded work without an account. An account is needed only to
   sync between devices.
5. **Easy to manage many objects.** Tags instead of folders; batch editing as a first-class feature.
6. **Your data stays yours.** Everything can be exported in open formats at any time.

### Avoiding the common complaints about GaiaGPS

Our impression of what users most often complain about (from memory, not research), and how this plan answers each:

| Complaint | Answer |
| --- | --- |
| Sync failures and lost data | Local-first: each device's own storage is the source of truth, and sync is an add-on that can't destroy local data. Deletes are recorded, not erased, so they sync safely. Undo for everything. |
| Slow with many waypoints and tracks | Performance budgets measured against a library 10× the size of the owner's, checked by automated tests. |
| Tedious folder management | Tags, filters by tag and built-in attributes, multi-select and batch actions. |
| Needing to log in or pay to see your own data | No account needed for anything except sync. |
| Unreliable offline maps | Offline regions are a core feature with their own storage management (Phase 3). |

## Quality bar

Measured against a **test library 10× the owner's**: 15,000 waypoints, 3,000 tracks, 800 routes (the owner has about
1,400, 300, and 80).

| Interaction | Target |
| --- | --- |
| Open the app (library already stored) to a usable map | under 1.5 s |
| Toggle a tag's visibility, apply a filter, or select an item | map and list update within 100 ms |
| Scroll the object list | 60 fps |
| Scrub a path's profile | 60 fps |
| Batch-edit 1,000 items (e.g. add a tag) | under 300 ms, one undo step |
| Import 300 GPX files | under 15 s, UI stays responsive |

Reliability:

- An edit is written to device storage within a fraction of a second, and survives closing the tab or app at any moment.
- Every change can be undone, including batch operations.
- Automated tests (unit plus in-browser end-to-end) run on every push and cover the main flows.

## Key decisions

### Local-first data

Each device keeps the full library in its own database and works entirely on its own. Sync, when it comes, exchanges
changes between devices; it never makes a device depend on a server to show or edit data.

Data model (version 2):

- **Objects** (waypoint, track, route; photos attach to waypoints): stable `id`, `createdAt`, `updatedAt`, and
  `deletedAt` (deletes are recorded so they can sync), plus `tags` (a list of tag ids) and the type's own fields.
- **Tags**: `id`, `name`, optional `color`. Renaming a tag doesn't touch the objects that use it.
- Each object is its own record in the browser's database (IndexedDB), not one big saved blob. Photo files are
  stored separately from their waypoints.
- All edits go through one command layer, which records undo history and writes changes in batches.

### Tags and visibility

Each tag has three states in the sidebar: **neutral**, **shown**, and **hidden**. An object is visible when all of
these are true:

1. It isn't individually hidden.
2. It has **none** of the hidden tags (hiding wins).
3. If any tags are shown, it has **at least one** of them.

Untagged objects get their own pseudo-tag. The same filter also works on built-in attributes: type, date, length,
source file, and "in the current map view". The sidebar always shows how many objects are visible ("Showing 312 of
1,480"), and a hidden object explains which rule hides it.

### Offline maps

The current base maps (OpenTopoMap, OpenStreetMap, Esri, USGS) don't permit bulk downloading for offline use, so
offline regions need a different source. The likely direction:

- A **vector base map built from OpenStreetMap data** (for example Protomaps or OpenMapTiles), hosted by us as
  files on cheap cloud storage, which the apps can download by region.
- **Contour lines and hillshade generated from the open elevation data** we already use, which can be downloaded too.
- **Satellite imagery online-only**, unless a provider with an offline license is affordable.

Hosting costs and licensing terms need research before committing; that's the first step of Phase 3.

### iOS app

Native Swift (SwiftUI) with MapLibre Native, which supports offline regions and background location for recording
tracks. The web and iOS apps share a written specification of the data model and sync format, plus shared test
fixtures (e.g. GPX files with their expected stats) that both apps must pass. Building it requires a Mac with Xcode.

## Phases

### Phase 0: Foundations

Fix what the goals require before building more on top.

- **Storage v2**: per-object records, the new data model, and a migration that carries over data already stored by
  the current version. Ask the browser to keep storage persistent.
- **Command layer with undo and redo** (Cmd/Ctrl-Z), used by every edit.
- **Offline app shell**: the web app loads and works with no connection after the first visit (service worker).
- **Test infrastructure**: an end-to-end test suite in the repo, a generator for the 10× test library, and
  performance checks against the quality bar. Run on every push via GitHub Actions.

Done when: existing features work on the new storage, data survives a forced close, every edit undoes, the app opens
offline, and the tests run automatically.

**Status (December 2026): done.** Results on the 10× library (`npm run e2e:perf`, no GPU, so map frames aren't
budgeted): opens to a listed library in about 1.4 s and draws every path by about 1.5 s; select, show/hide, a 1,000-item
batch hide and its undo, and search each take under 30 ms of main-thread work; list scrolling holds 60 fps; scrubbing
a 6,000-point track takes under 2 ms per move. Not yet measured: importing 300 files (Phase 1). Possible next gain:
load path previews separately from the rest, so the list appears before the map data is ready.

### Phase 1: Data management

- Tags: create, rename, merge, delete, color; tag objects from the list, the detail view, or a batch.
- The tag and attribute filter with the visibility rule above, the visible count, and "why is this hidden".
- Multi-select: click, Shift-click, Cmd/Ctrl-click, select all matching, and box select on the map.
- Batch actions: add/remove tags, color, show/hide, delete, export. All undoable as one step.
- A list that stays fast with thousands of items (virtualized), with sorting and search.
- Bulk import of many files at once, including a full GaiaGPS export.
- Export: selected items or the whole library, as GPX and GeoJSON; plus a complete backup file.

Done when: the owner's full Gaia library imports, and the quality bar holds on the 10× library.

**Status (December 2026): built; waiting on a real Gaia export.** Everything above is in place (see the README for
how each works). On the 10× library, now with 40 tags: hiding a tag, showing only one, hiding a type or resetting the
filter takes 20–50 ms of main-thread work; tagging 1,000 items takes about 16 ms; selecting all 18,800 items (and
highlighting them on the map) about 13 ms; importing 300 GPX files about 8 s, with the page responsive throughout
(longest task about 0.2 s, when the batch is added). The open question is the import of the owner's Gaia library:
Gaia's help pages couldn't be read from the build environment, so the importer reads the formats Gaia exports in
(GPX, KML, GeoJSON, and zips of them, with folders as tags) without having been checked against a real export.

Possible improvements: parse files in a worker (the browser's XML parser is most of an import's time and runs on the
main thread, between which the page stays responsive); load path previews separately from the rest of the library so
the list appears sooner.

### Phase 2: Object features

- Photos become waypoints from their GPS metadata (including iPhone HEIC photos), with thumbnails on the map.
- Create and edit waypoints on the map; icons.
- Basic track editing: trim, split, merge.
- Time zones: show times in the zone where a track was recorded.

### Phase 3: Offline maps

- Research and choose the base map source and hosting (cost, licensing, style).
- Vector base map, contours, and hillshade.
- Download regions for offline use, see their size, and manage storage.

### Phase 4: Sync and accounts

- Choose the backend and sign-in approach.
- Change-based sync with recorded deletes. Conflicts resolve per field, with the most recent edit winning.
- Sync is optional: signing out never removes data from a device.

### Phase 5: iOS app

Can start once Phase 1 has settled the data model, and run alongside Phases 3–4.

- Native app with the same library, tags, filters, and path inspection.
- Offline regions, and recording tracks in the background.
- Sync with the web app.

### Later

- Areas (polygons).
- Route planning that follows trails.

## Open questions

- Base map source, hosting, and cost (Phase 3).
- Sync backend and sign-in method (Phase 4).
- Whether tags need hierarchy (e.g. `Trips/2024`) or stay flat.
- The app's name: "Waymark" is a placeholder.
