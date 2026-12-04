import type { CoordFormat, Units } from './settings';

function dms(value: number, pos: string, neg: string): string {
  const hemi = value >= 0 ? pos : neg;
  const abs = Math.abs(value);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = (mFloat - m) * 60;
  return `${d}°${String(m).padStart(2, '0')}′${s.toFixed(1).padStart(4, '0')}″${hemi}`;
}

export function formatLatLon(lat: number, lon: number, fmt: CoordFormat): string {
  if (fmt === 'dms') return `${dms(lat, 'N', 'S')} ${dms(lon, 'E', 'W')}`;
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

export function formatElevation(meters: number, units: Units): string {
  return units === 'imperial'
    ? `${Math.round(meters * 3.28084).toLocaleString()} ft`
    : `${Math.round(meters).toLocaleString()} m`;
}

export function formatDistance(meters: number, units: Units): string {
  if (units === 'imperial') {
    const mi = meters / 1609.344;
    return mi < 0.1 ? `${Math.round(meters * 3.28084)} ft` : `${mi.toFixed(mi < 10 ? 2 : 1)} mi`;
  }
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(meters < 10000 ? 2 : 1)} km`;
}
