import { isShown, useVisibility } from '../../model/visibility';
import { useEffect, useMemo, useRef } from 'react';
import { Marker, type AddLayerObject, type Map as MLMap } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { useMap } from '../../map/MapContext';
import { hitObjectId } from '../../map/MapSelection';
import { useGeoJsonLayers } from '../../map/useGeoJsonLayers';
import { selectSelected, useObjects } from '../../model/store';
import { useSettings } from '../../model/settings';
import { formatClock, formatElevation } from '../../model/format';
import { isPath, type PathObject } from '../../model/types';
import type { ProfilePoint } from './profile';
import { nearestIndex } from './profile';
import { useCursor, usePathCursor } from './cursor';
import { usePathProfile } from './terrain';
import { toolActive } from '../../tools/tool';

/** The selected path at full resolution, wider than the rest. Routes are dashed, as in RouteLayer. */
const selectedLayers = (dashed: boolean): AddLayerObject[] => [
  {
    id: 'path-selected-casing',
    type: 'line',
    source: 'path-selected',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.9 },
  },
  {
    id: 'path-selected',
    type: 'line',
    source: 'path-selected',
    layout: dashed ? { 'line-join': 'round' } : { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 5, ...(dashed && { 'line-dasharray': [2, 1.5] }) },
  },
];
const SELECTED_TRACK = selectedLayers(false);
const SELECTED_ROUTE = selectedLayers(true);

const STRETCH_LAYERS: AddLayerObject[] = [
  {
    id: 'path-stretch-casing',
    type: 'line',
    source: 'path-stretch',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#1d2b24', 'line-width': 10, 'line-opacity': 0.85 },
  },
  {
    id: 'path-stretch',
    type: 'line',
    source: 'path-stretch',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#ffd43b', 'line-width': 5 },
  },
];

const END_LAYERS: AddLayerObject[] = [
  {
    id: 'path-ends',
    type: 'circle',
    source: 'path-ends',
    paint: {
      'circle-radius': 6,
      'circle-color': ['match', ['get', 'kind'], 'start', '#2f9e44', '#e03131'],
      'circle-stroke-color': '#fff',
      'circle-stroke-width': 2.5,
    },
  },
];

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Map furniture for the selected path: start/end dots, scrub and reference markers, and the stretch between them. */
export function PathOverlay() {
  const selected = useObjects(selectSelected);
  const filtered = useVisibility((s) => s.filtered);
  if (!selected || !isPath(selected) || !isShown(selected, filtered)) return null;
  return <SelectedPath key={selected.id} path={selected} />;
}

function SelectedPath({ path }: { path: PathObject }) {
  const profile = usePathProfile(path);
  return profile ? <PathFurniture path={path} points={profile.points} /> : null;
}

function PathFurniture({ path, points }: { path: PathObject; points: ProfilePoint[] }) {
  const map = useMap()!;
  const { index, refIndex, source } = usePathCursor(points);

  // Leaving this path clears its cursor.
  useEffect(() => () => useCursor.getState().clear(), []);

  const line = useMemo<FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { color: path.color },
          geometry: { type: 'MultiLineString', coordinates: segmentLines(points, 0, points.length - 1) },
        },
      ],
    }),
    [points, path.color],
  );

  const ends = useMemo<FeatureCollection>(() => {
    if (points.length < 2) return EMPTY;
    const f = (kind: string, p: ProfilePoint) => ({
      type: 'Feature' as const,
      properties: { kind },
      geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
    });
    return { type: 'FeatureCollection', features: [f('start', points[0]), f('end', points[points.length - 1])] };
  }, [points]);

  const stretch = useMemo<FeatureCollection>(() => {
    if (refIndex === null || index === null || refIndex === index) return EMPTY;
    const lines = segmentLines(points, Math.min(refIndex, index), Math.max(refIndex, index));
    return {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } }],
    };
  }, [points, index, refIndex]);

  useGeoJsonLayers(map, 'path-selected', line, path.type === 'route' ? SELECTED_ROUTE : SELECTED_TRACK);
  useGeoJsonLayers(map, 'path-stretch', stretch, STRETCH_LAYERS);
  useGeoJsonLayers(map, 'path-ends', ends, END_LAYERS);

  // Hovering the path scrubs it; clicking it sets the reference point.
  useEffect(() => {
    const onPath = (e: { point: { x: number; y: number } }) => hitObjectId(map, e.point) === path.id;
    const at = (e: { lngLat: { lng: number; lat: number } }) => nearestIndex(points, e.lngLat.lng, e.lngLat.lat);
    type Ev = { point: { x: number; y: number }; lngLat: { lng: number; lat: number } };
    const onMove = (e: Ev) => onPath(e) && useCursor.getState().scrub(points, at(e), 'map');
    const onClick = (e: Ev) => !toolActive() && onPath(e) && useCursor.getState().setRef(points, at(e));
    map.on('mousemove', onMove);
    map.on('click', onClick);
    return () => {
      map.off('mousemove', onMove);
      map.off('click', onClick);
    };
  }, [map, path.id, points]);

  const scrubPt = index !== null ? points[index] : undefined;
  const refPt = refIndex !== null ? points[refIndex] : undefined;

  useEffect(() => {
    if (scrubPt && source === 'chart' && !map.getBounds().contains([scrubPt.lon, scrubPt.lat])) {
      map.easeTo({ center: [scrubPt.lon, scrubPt.lat], duration: 300 });
    }
  }, [map, scrubPt, source]);

  return (
    <>
      <PointMarker map={map} point={refPt} kind="ref" color={path.color} />
      <PointMarker map={map} point={scrubPt} kind="scrub" color={path.color} />
    </>
  );
}

/** Coordinates of points a..b (inclusive), one line per segment so gaps in a track stay gaps. */
function segmentLines(points: ProfilePoint[], a: number, b: number): number[][][] {
  const lines: number[][][] = [];
  for (let k = a; k <= b; k++) {
    if (k === a || points[k].seg !== points[k - 1].seg) lines.push([]);
    lines[lines.length - 1].push([points[k].lon, points[k].lat]);
  }
  return lines;
}

/** DOM marker on the path, above every map layer. The scrub marker is labelled with elevation and time. */
function PointMarker({ map, point, kind, color }: { map: MLMap; point?: ProfilePoint; kind: 'scrub' | 'ref'; color: string }) {
  const units = useSettings((s) => s.units);
  const marker = useRef<{ m: Marker; label: HTMLElement } | null>(null);

  useEffect(() => {
    const el = document.createElement('div');
    el.className = `path-marker ${kind}-marker`;
    el.innerHTML = '<div class="marker-label"></div><div class="marker-dot"></div>';
    const m = new Marker({ element: el, anchor: 'bottom', offset: [0, 9] });
    marker.current = { m, label: el.querySelector('.marker-label')! };
    return () => {
      m.remove();
      marker.current = null;
    };
  }, [kind]);

  useEffect(() => {
    marker.current?.m.getElement().style.setProperty('--path-color', color);
  }, [color]);

  useEffect(() => {
    const mk = marker.current;
    if (!mk) return;
    if (!point) {
      mk.m.remove();
      return;
    }
    mk.m.setLngLat([point.lon, point.lat]).addTo(map);
    const parts: string[] = [];
    if (kind === 'ref') parts.push('Reference');
    else {
      if (point.ele !== undefined) parts.push(formatElevation(point.ele, units));
      if (point.time !== undefined) parts.push(formatClock(point.time));
    }
    mk.label.textContent = parts.join(' · ');
    mk.label.hidden = parts.length === 0;
  }, [map, point, units, kind]);

  return null;
}
