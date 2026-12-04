import type { StyleSpecification } from 'maplibre-gl';

export interface Basemap {
  id: string;
  name: string;
  description: string;
  tiles: string[];
  maxzoom: number;
  attribution: string;
}

const OSM = '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors';

export const BASEMAPS: Basemap[] = [
  {
    id: 'opentopo',
    name: 'OpenTopoMap',
    description: 'Worldwide topo with contours',
    tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`),
    maxzoom: 17,
    attribution: `${OSM}, SRTM | Style © <a href="https://opentopomap.org" target="_blank">OpenTopoMap</a> (CC-BY-SA)`,
  },
  {
    id: 'usgs-topo',
    name: 'USGS Topo',
    description: 'US National Map topo',
    tiles: ['https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}'],
    maxzoom: 16,
    attribution: 'USGS The National Map',
  },
  {
    id: 'esri-topo',
    name: 'World Topo',
    description: 'Esri shaded relief topo',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'],
    maxzoom: 19,
    attribution: 'Tiles © Esri — Esri, HERE, Garmin, USGS, NGA, EPA, NPS',
  },
  {
    id: 'satellite',
    name: 'Satellite',
    description: 'Esri World Imagery',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    maxzoom: 19,
    attribution: 'Imagery © Esri — Maxar, Earthstar Geographics, USDA, USGS',
  },
  {
    id: 'osm',
    name: 'OpenStreetMap',
    description: 'Standard street map',
    tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
    maxzoom: 19,
    attribution: OSM,
  },
];

/** Terrarium-encoded elevation tiles (AWS Open Data). Used for hillshade, 3D terrain and cursor elevation. */
export const DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const DEM_MAXZOOM = 15;
const DEM_ATTRIBUTION = 'Elevation: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank">Terrain Tiles</a>';

export const basemapLayerId = (id: string) => `basemap-${id}`;

/** Converts lon/lat to a slippy-map tile URL, used for picker thumbnails. */
export function thumbnailUrl(b: Basemap, lon = -121.76, lat = 46.85, z = 11): string {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return b.tiles[0].replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
}

/**
 * Every basemap lives in one style and is toggled by visibility, so switching basemaps
 * never disturbs the data layers drawn on top.
 */
export function buildStyle(activeId: string, hillshade: boolean): StyleSpecification {
  const style: StyleSpecification = {
    version: 8,
    sources: {
      'dem-hillshade': {
        type: 'raster-dem',
        tiles: [DEM_TILES],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: DEM_MAXZOOM,
        attribution: DEM_ATTRIBUTION,
      },
      'dem-terrain': {
        type: 'raster-dem',
        tiles: [DEM_TILES],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: DEM_MAXZOOM,
        attribution: DEM_ATTRIBUTION,
      },
    },
    layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e8e6df' } }],
  };
  for (const b of BASEMAPS) {
    style.sources[b.id] = { type: 'raster', tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom, attribution: b.attribution };
    style.layers.push({
      id: basemapLayerId(b.id),
      type: 'raster',
      source: b.id,
      layout: { visibility: b.id === activeId ? 'visible' : 'none' },
    });
  }
  style.layers.push({
    id: 'hillshade',
    type: 'hillshade',
    source: 'dem-hillshade',
    layout: { visibility: hillshade ? 'visible' : 'none' },
    paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#2b2b2b' },
  });
  return style;
}

/** Id of the topmost basemap layer; data layers are added above it. */
export const TOP_BASE_LAYER = 'hillshade';
