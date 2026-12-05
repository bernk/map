import { useEffect, useState } from 'react';
import type { PathObject, Segments } from '../model/types';
import { getLibrary, openLibrary } from '../model/store';

/**
 * Full points for paths, loaded from the database on demand and kept in a small cache. The same
 * array is returned for a path for as long as it's cached, so derived data can be keyed by it.
 */
const CACHE_SIZE = 24;
const cache = new Map<string, Segments>();
const loading = new Map<string, Promise<Segments | null>>();

export function rememberPoints(id: string, segments: Segments) {
  cache.delete(id);
  cache.set(id, segments);
  while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
}

export function cachedPoints(id: string): Segments | undefined {
  const s = cache.get(id);
  if (s) rememberPoints(id, s); // most recently used
  return s;
}

/** A path's points; null if they can't be found. */
export function loadPoints(id: string): Promise<Segments | null> {
  const hit = cachedPoints(id);
  if (hit) return Promise.resolve(hit);
  let p = loading.get(id);
  if (!p) {
    p = (async () => {
      await openLibrary();
      const segments = await getLibrary()?.loadPoints(id);
      if (!segments) return null;
      rememberPoints(id, segments);
      return segments;
    })().finally(() => loading.delete(id));
    loading.set(id, p);
  }
  return p;
}

/**
 * The path's points: undefined while loading (usually a few milliseconds), null if they're missing.
 */
export function usePathPoints(path: PathObject): Segments | null | undefined {
  const [state, setState] = useState<{ id: string; segments: Segments | null } | null>(null);
  const hit = cachedPoints(path.id);
  useEffect(() => {
    if (hit) return;
    let live = true;
    loadPoints(path.id).then(
      (segments) => live && setState({ id: path.id, segments }),
      () => live && setState({ id: path.id, segments: null }),
    );
    return () => {
      live = false;
    };
  }, [path.id, hit]);
  if (hit) return hit;
  return state?.id === path.id ? state.segments : undefined;
}
