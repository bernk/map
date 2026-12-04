import { useEffect, useMemo, useRef } from 'react';
import { Marker, type AddLayerObject } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { useMap } from '../../map/MapContext';
import { useGeoJsonLayers, whenSelected } from '../../map/useGeoJsonLayers';
import { useObjects } from '../../model/store';
import { useSettings } from '../../model/settings';
import { formatClock, formatElevation } from '../../model/format';
import type { Track } from '../../model/types';
import { nearestIndex, trackProfile } from './profile';
import { useScrub } from './scrub';

const LINE_LAYERS: AddLayerObject[] = [
  {
    id: 'track-casing',
    type: 'line',
    source: 'tracks',
    layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': whenSelected(1, 0) },
    paint: { 'line-color': '#ffffff', 'line-width': whenSelected(9, 6), 'line-opacity': 0.9 },
  },
  {
    id: 'track-line',
    type: 'line',
    source: 'tracks',
    layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': whenSelected(1, 0) },
    paint: { 'line-color': ['get', 'color'], 'line-width': whenSelected(5, 3.5) },
  },
  {
    // Invisible wide line: easier to click and hover than the drawn one.
    id: 'track-hit',
    type: 'line',
    source: 'tracks',
    paint: { 'line-color': '#000', 'line-width': 16, 'line-opacity': 0 },
  },
];

const END_LAYERS: AddLayerObject[] = [
  {
    id: 'track-ends',
    type: 'circle',
    source: 'track-ends',
    paint: {
      'circle-radius': 6,
      'circle-color': ['match', ['get', 'kind'], 'start', '#2f9e44', '#e03131'],
      'circle-stroke-color': '#fff',
      'circle-stroke-width': 2.5,
    },
  },
];

export function TrackLayer() {
  const map = useMap()!;
  const objects = useObjects((s) => s.objects);
  const selectedId = useObjects((s) => s.selectedId);

  const tracks = useMemo(() => objects.filter((o): o is Track => o.type === 'track' && o.visible), [objects]);
  const selected = tracks.find((t) => t.id === selectedId);

  const lines = useMemo<FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: tracks.map((t) => ({
        type: 'Feature',
        properties: { id: t.id, color: t.color, selected: t.id === selectedId },
        geometry: { type: 'MultiLineString', coordinates: t.segments.map((s) => s.map((p) => [p.lon, p.lat])) },
      })),
    }),
    [tracks, selectedId],
  );

  const ends = useMemo<FeatureCollection>(() => {
    const pts = selected?.segments.flat() ?? [];
    if (pts.length < 2) return { type: 'FeatureCollection', features: [] };
    const f = (kind: string, p: { lon: number; lat: number }) => ({
      type: 'Feature' as const,
      properties: { kind },
      geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
    });
    return { type: 'FeatureCollection', features: [f('start', pts[0]), f('end', pts[pts.length - 1])] };
  }, [selected]);

  useGeoJsonLayers(map, 'tracks', lines, LINE_LAYERS);
  useGeoJsonLayers(map, 'track-ends', ends, END_LAYERS);

  // Hovering the selected track on the map scrubs it.
  useEffect(() => {
    if (!selected) return;
    const { points } = trackProfile(selected);
    const onMove = (e: { lngLat: { lng: number; lat: number }; features?: { properties: { id?: string } }[] }) => {
      if (e.features?.some((f) => f.properties.id === selected.id)) {
        useScrub.getState().set(selected.id, nearestIndex(points, e.lngLat.lng, e.lngLat.lat), 'map');
      }
    };
    map.on('mousemove', 'track-hit', onMove);
    return () => {
      map.off('mousemove', 'track-hit', onMove);
    };
  }, [map, selected]);

  return selected ? <ScrubMarker track={selected} /> : null;
}

/** DOM marker at the scrub position, labelled with elevation and time. Sits above every map layer. */
function ScrubMarker({ track }: { track: Track }) {
  const map = useMap()!;
  const { objectId, index, source } = useScrub();
  const units = useSettings((s) => s.units);
  const marker = useRef<{ m: Marker; label: HTMLElement } | null>(null);

  useEffect(() => {
    const el = document.createElement('div');
    el.className = 'scrub-marker';
    el.innerHTML = '<div class="scrub-label"></div><div class="scrub-dot"></div>';
    const m = new Marker({ element: el, anchor: 'bottom', offset: [0, 9] });
    marker.current = { m, label: el.querySelector('.scrub-label')! };
    return () => {
      m.remove();
      marker.current = null;
    };
  }, []);

  useEffect(() => {
    marker.current?.m.getElement().style.setProperty('--track-color', track.color);
  }, [track.color]);

  const { points } = trackProfile(track);
  const pt = objectId === track.id && index !== null ? points[index] : undefined;

  useEffect(() => {
    const mk = marker.current;
    if (!mk) return;
    if (!pt) {
      mk.m.remove();
      return;
    }
    mk.m.setLngLat([pt.lon, pt.lat]).addTo(map);
    const parts = [];
    if (pt.ele !== undefined) parts.push(formatElevation(pt.ele, units));
    if (pt.time !== undefined) parts.push(formatClock(pt.time));
    mk.label.textContent = parts.join(' · ');
    mk.label.hidden = parts.length === 0;
    if (source === 'chart' && !map.getBounds().contains([pt.lon, pt.lat])) {
      map.easeTo({ center: [pt.lon, pt.lat], duration: 300 });
    }
  }, [map, pt, units, source]);

  return null;
}
