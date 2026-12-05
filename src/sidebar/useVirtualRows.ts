import { useLayoutEffect, useMemo, useState, type RefObject } from 'react';

/**
 * Windowing for a long list with known row heights: only rows in (or near) view are rendered, so the list
 * stays fast with tens of thousands of items. Returns the total height and the range of rows to render.
 */
export function useVirtualRows(scroller: RefObject<HTMLElement | null>, heights: number[], overscan = 8) {
  const offsets = useMemo(() => {
    const o = new Float64Array(heights.length + 1);
    for (let i = 0; i < heights.length; i++) o[i + 1] = o[i] + heights[i];
    return o;
  }, [heights]);
  const [view, setView] = useState({ top: 0, height: 800 });

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      setView((v) => (v.top === el.scrollTop && v.height === el.clientHeight ? v : { top: el.scrollTop, height: el.clientHeight }));
    };
    read();
    const onScroll = () => (frame ||= requestAnimationFrame(read));
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [scroller]);

  const total = offsets[heights.length];
  const first = Math.max(0, upperBound(offsets, view.top) - 1 - overscan);
  const last = Math.min(heights.length, upperBound(offsets, view.top + view.height) + overscan);
  return { total, first, last, offsetOf: (i: number) => offsets[i] };
}

/** Index of the first offset greater than x. */
function upperBound(a: Float64Array, x: number): number {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Remembers a scroll position across unmounts (e.g. the list while an item's detail is open). */
export function useRememberedScroll(scroller: RefObject<HTMLElement | null>, store: { top: number }) {
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = store.top;
    const save = () => (store.top = el.scrollTop);
    el.addEventListener('scroll', save, { passive: true });
    return () => el.removeEventListener('scroll', save);
  }, [scroller, store]);
}
