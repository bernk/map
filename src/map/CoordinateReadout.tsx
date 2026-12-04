import { useEffect, useRef, useState } from 'react';
import type { Map as MLMap } from 'maplibre-gl';
import { elevationAt } from './dem';
import { useSettings } from '../model/settings';
import { formatElevation, formatLatLon } from '../model/format';

/** Shows the coordinates and terrain elevation under the cursor (or map center on touch devices). */
export function CoordinateReadout({ map }: { map: MLMap }) {
  const { coordFormat, units, set } = useSettings();
  const [pos, setPos] = useState<{ lat: number; lon: number } | null>(null);
  const [ele, setEle] = useState<number | null>(null);
  const [zoom, setZoom] = useState(map.getZoom());
  const latest = useRef(0);

  useEffect(() => {
    const update = (lat: number, lon: number) => {
      setPos({ lat, lon });
      const req = ++latest.current;
      elevationAt(lat, lon).then((e) => req === latest.current && setEle(e));
    };
    // With no pointer over the map (touch devices, or the mouse elsewhere), show the map center.
    let pointerOnMap = false;
    const onMove = (e: { lngLat: { lat: number; lng: number } }) => {
      pointerOnMap = true;
      update(e.lngLat.lat, e.lngLat.lng);
    };
    const onOut = () => {
      pointerOnMap = false;
      showCenter();
    };
    const showCenter = () => {
      const c = map.getCenter();
      update(c.lat, c.lng);
    };
    const onView = () => {
      setZoom(map.getZoom());
      if (!pointerOnMap) showCenter();
    };
    onView();
    map.on('mousemove', onMove);
    map.on('mouseout', onOut);
    map.on('moveend', onView);
    map.on('zoom', onView);
    return () => {
      map.off('mousemove', onMove);
      map.off('mouseout', onOut);
      map.off('moveend', onView);
      map.off('zoom', onView);
    };
  }, [map]);

  return (
    <button
      className="coord-readout"
      title="Click to switch coordinate format"
      onClick={() => set({ coordFormat: coordFormat === 'dd' ? 'dms' : 'dd' })}
    >
      {pos ? formatLatLon(pos.lat, pos.lon, coordFormat) : '—'}
      {ele !== null && <span className="sep">{formatElevation(ele, units)}</span>}
      <span className="sep muted">z{zoom.toFixed(1)}</span>
    </button>
  );
}
