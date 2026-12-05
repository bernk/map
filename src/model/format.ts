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

export function formatSpeed(mps: number, units: Units): string {
  return units === 'imperial' ? `${(mps * 2.236936).toFixed(1)} mph` : `${(mps * 3.6).toFixed(1)} km/h`;
}

/** Compact duration: "45s", "12m", "3h 05m". */
export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/** Clock-style elapsed time: "12:05", "1:12:05". */
export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// Formatters are made once: creating one per call (as toLocaleTimeString does) is slow enough to matter
// when scrubbing or listing thousands of items.
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const date = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export const formatClock = (t: number) => clock.format(t);
export const formatDate = (t: number) => date.format(t);
export const formatShortDate = (t: number) => shortDate.format(t);

/** Meters → display units for elevation (ft or m) and distance (mi or km). */
export const eleFactor = (u: Units) => (u === 'imperial' ? 3.28084 : 1);
export const distFactor = (u: Units) => (u === 'imperial' ? 1 / 1609.344 : 1 / 1000);
export const eleUnit = (u: Units) => (u === 'imperial' ? 'ft' : 'm');
export const distUnit = (u: Units) => (u === 'imperial' ? 'mi' : 'km');
