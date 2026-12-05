import { useEffect, useMemo, useRef, useState } from 'react';
import { Marker, type AddLayerObject, type Map as MLMap } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { Ruler, X } from 'lucide-react';
import { useMap } from '../map/MapContext';
import { useGeoJsonLayers } from '../map/useGeoJsonLayers';
import { greatCircle, haversine } from '../model/geometry';
import { formatDistance } from '../model/format';
import { useSettings } from '../model/settings';
import type { GeoPoint } from '../model/types';
import { useTool } from './tool';

/** Toolbar button that switches measure mode on and off. */
export function MeasureButton() {
  const { tool, setTool } = useTool();
  const on = tool === 'measure';
  return (
    <button
      className={`map-button ${on ? 'active' : ''}`}
      title={on ? 'Stop measuring (Esc)' : 'Measure distance'}
      aria-pressed={on}
      onClick={() => setTool(on ? null : 'measure')}
    >
      <Ruler size={20} />
    </button>
  );
}

/** Measure mode, mounted only while it's active. */
export function MeasureTool() {
  const tool = useTool((s) => s.tool);
  return tool === 'measure' ? <ActiveMeasure /> : null;
}

const LAYERS: AddLayerObject[] = [
  {
    id: 'measure-casing',
    type: 'line',
    source: 'measure',
    layout: { 'line-cap': 'round' },
    paint: { 'line-color': '#fff', 'line-width': 6, 'line-opacity': 0.9 },
  },
  {
    id: 'measure-line',
    type: 'line',
    source: 'measure',
    layout: { 'line-cap': 'round' },
    paint: {
      'line-color': '#1d2b24',
      'line-width': 2.5,
      'line-dasharray': ['case', ['get', 'preview'], ['literal', [1, 2]], ['literal', [3, 2]]],
    },
  },
];

function ActiveMeasure() {
  const map = useMap()!;
  const units = useSettings((s) => s.units);
  const setTool = useTool((s) => s.setTool);
  const [points, setPoints] = useState<GeoPoint[]>([]);
  const [hover, setHover] = useState<GeoPoint | null>(null);

  // Clicks place points: first A, then B; a third click starts over.
  useEffect(() => {
    const canvas = map.getCanvas();
    canvas.classList.add('measuring');
    const onClick = (e: { lngLat: { lng: number; lat: number } }) => {
      const p = { lat: e.lngLat.lat, lon: e.lngLat.lng };
      setPoints((pts) => (pts.length === 1 ? [pts[0], p] : [p]));
    };
    const onMove = (e: { lngLat: { lng: number; lat: number } }) => setHover({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    const onOut = () => setHover(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setTool(null);
    map.on('click', onClick);
    map.on('mousemove', onMove);
    map.on('mouseout', onOut);
    window.addEventListener('keydown', onKey);
    return () => {
      canvas.classList.remove('measuring');
      map.off('click', onClick);
      map.off('mousemove', onMove);
      map.off('mouseout', onOut);
      window.removeEventListener('keydown', onKey);
    };
  }, [map, setTool]);

  // With one point placed, preview the line to the cursor.
  const preview = points.length === 1 && hover !== null;
  const ends = points.length === 2 ? points : preview ? [points[0], hover] : null;
  const distance = ends ? haversine(ends[0], ends[1]) : null;

  const data = useMemo<FeatureCollection>(() => {
    if (!ends) return { type: 'FeatureCollection', features: [] };
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { preview },
          geometry: { type: 'LineString', coordinates: greatCircle(ends[0], ends[1]).map((p) => [p.lon, p.lat]) },
        },
      ],
    };
  }, [ends?.[0], ends?.[1], preview]);
  useGeoJsonLayers(map, 'measure', data, LAYERS);

  const verb = matchMedia('(hover: none)').matches ? 'Tap' : 'Click';
  const mid = ends ? greatCircle(ends[0], ends[1], 2)[1] : null;
  const move = (i: number) => (p: GeoPoint) => setPoints((pts) => pts.map((q, j) => (j === i ? p : q)));

  return (
    <>
      <div className="measure-banner" role="status">
        <Ruler size={16} />
        {points.length === 0 ? (
          <span>{verb} the map to start measuring</span>
        ) : points.length === 1 ? (
          <span>{verb} a second point</span>
        ) : (
          <>
            <span className="wide">Drag A or B to adjust · {verb.toLowerCase()} to start over</span>
            <span className="narrow">Drag A or B to adjust</span>
          </>
        )}
        <button className="icon-button" onClick={() => setTool(null)} aria-label="Stop measuring" title="Stop measuring (Esc)">
          <X size={16} />
        </button>
      </div>
      {points.map((p, i) => (
        <EndMarker key={i} map={map} point={p} onMove={move(i)} label={i === 0 ? 'A' : 'B'} />
      ))}
      {mid && distance !== null && <DistanceLabel map={map} point={mid} text={formatDistance(distance, units)} />}
    </>
  );
}

/** A draggable end of the measuring line. */
function EndMarker({ map, point, onMove, label }: { map: MLMap; point: GeoPoint; onMove: (p: GeoPoint) => void; label: string }) {
  const marker = useRef<Marker | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  useEffect(() => {
    const el = document.createElement('div');
    el.className = 'measure-end';
    el.textContent = label;
    el.setAttribute('aria-label', `Measure point ${label}`);
    const m = new Marker({ element: el, draggable: true }).setLngLat([point.lon, point.lat]).addTo(map);
    m.on('drag', () => {
      const ll = m.getLngLat();
      onMoveRef.current({ lat: ll.lat, lon: ll.lng });
    });
    marker.current = m;
    return () => {
      m.remove();
    };
    // Created once per end; position updates below.
  }, [map, label]);

  useEffect(() => {
    marker.current?.setLngLat([point.lon, point.lat]);
  }, [point]);

  return null;
}

function DistanceLabel({ map, point, text }: { map: MLMap; point: GeoPoint; text: string }) {
  const marker = useRef<{ m: Marker; el: HTMLElement } | null>(null);
  useEffect(() => {
    const el = document.createElement('div');
    el.className = 'measure-label';
    const m = new Marker({ element: el }).setLngLat([0, 0]);
    marker.current = { m, el };
    return () => {
      m.remove();
    };
  }, [map]);
  useEffect(() => {
    const mk = marker.current!;
    mk.el.textContent = text;
    mk.m.setLngLat([point.lon, point.lat]).addTo(map);
  }, [map, point, text]);
  return null;
}
