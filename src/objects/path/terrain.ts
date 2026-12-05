import { useEffect } from 'react';
import { create } from 'zustand';
import { elevationAt } from '../../map/dem';
import type { PathObject, Segments } from '../../model/types';
import { usePathPoints } from '../../data/points';
import { computeProfile, densify, pathProfile, type PathProfile } from './profile';

/** Where a profile's elevations come from. */
export type EleSource = 'recorded' | 'terrain' | 'loading' | 'none';
export interface ResolvedProfile extends PathProfile {
  eleSource: EleSource;
}

type Fill = { status: 'loading' } | { status: 'done'; profile: PathProfile } | { status: 'failed' };
const fills = new WeakMap<PathProfile, Fill>();
const resolved = new WeakMap<PathProfile, Map<EleSource, ResolvedProfile>>();
/** Bumped whenever a terrain fill finishes, so components re-read the cache. */
const useFillVersion = create(() => ({ v: 0 }));

function resolve(p: PathProfile, eleSource: EleSource): ResolvedProfile {
  let m = resolved.get(p);
  if (!m) resolved.set(p, (m = new Map()));
  let r = m.get(eleSource);
  if (!r) m.set(eleSource, (r = { ...p, eleSource }));
  return r;
}

const EMPTY: Segments = [];

/**
 * The profile every view of a path should use, or null while its points load (or if they're missing).
 * Paths with recorded elevation use it as is. Paths without (most GPX routes, some tracks) are
 * densified and filled from terrain data in the background; until that finishes the profile has no
 * elevation. Returned objects are stable, so `points` identity can key cursor positions.
 */
export function usePathProfile(path: PathObject): ResolvedProfile | null {
  useFillVersion((s) => s.v);
  const segments = usePathPoints(path);
  const base = pathProfile(segments ?? EMPTY);
  const needsFill = !!segments && !base.hasEle && base.points.length > 0;

  useEffect(() => {
    if (!segments || !needsFill || fills.has(base)) return;
    fills.set(base, { status: 'loading' });
    fillFromTerrain(segments, base.stats.distance)
      .then((profile) => fills.set(base, profile ? { status: 'done', profile } : { status: 'failed' }))
      .catch(() => fills.set(base, { status: 'failed' }))
      .finally(() => useFillVersion.setState((s) => ({ v: s.v + 1 })));
  }, [base, needsFill, segments]);

  if (!segments) return null;
  if (!needsFill) return resolve(base, base.hasEle ? 'recorded' : 'none');
  const fill = fills.get(base);
  if (fill?.status === 'done') return resolve(fill.profile, 'terrain');
  return resolve(base, fill?.status === 'failed' ? 'none' : 'loading');
}

async function fillFromTerrain(segments: Segments, distance: number): Promise<PathProfile | null> {
  // Aim for at most ~4000 samples; pick a DEM zoom that keeps the tile count reasonable.
  const spacing = Math.max(15, distance / 4000);
  const zoom = distance > 50_000 ? 12 : distance > 15_000 ? 13 : 14;
  const dense = densify(segments, spacing);
  const flat = dense.flat();
  const eles = await Promise.all(flat.map((p) => p.ele ?? elevationAt(p.lat, p.lon, zoom)));
  if (eles.every((e) => e === null)) return null;

  // Patch any samples that failed (e.g. a tile didn't load) from the nearest earlier/later value.
  let last = eles.find((e) => e !== null)!;
  const filled = eles.map((e) => (e === null ? last : (last = e)));
  let k = 0;
  return computeProfile(dense.map((seg) => seg.map((p) => ({ ...p, ele: filled[k++] }))));
}
