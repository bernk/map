import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { X } from 'lucide-react';
import type { Track } from '../../model/types';
import { useSettings } from '../../model/settings';
import {
  distFactor,
  distUnit,
  eleFactor,
  eleUnit,
  formatClock,
  formatDistance,
  formatDuration,
  formatElapsed,
  formatElevation,
  formatSpeed,
} from '../../model/format';
import { speedAt, trackProfile } from './profile';
import { useScrub } from './scrub';

const M = { l: 52, r: 16, t: 12, b: 24 };
type Axis = 'distance' | 'time';

/** Bottom panel: elevation profile that doubles as a scrubber along the track. */
export function ElevationPanel({ obj }: { obj: Track }) {
  const { points, hasEle, hasTime, stats } = trackProfile(obj);
  const units = useSettings((s) => s.units);
  const setSettings = useSettings((s) => s.set);
  const [axisPref, setAxis] = useState<Axis>('distance');
  const axis: Axis = hasTime ? axisPref : 'distance';
  const scrub = useScrub();
  const index = scrub.objectId === obj.id ? scrub.index : null;
  const [box, size] = useSize<HTMLDivElement>();
  const gradientId = useId();

  // Leaving this track clears the scrub position.
  useEffect(() => () => useScrub.getState().clear(), [obj.id]);

  // x values in display units: miles/km, or hours since start. Kept monotonic for binary search.
  const xs = useMemo(() => {
    if (axis === 'distance') return points.map((p) => p.dist * distFactor(units));
    let last = stats.start!;
    return points.map((p) => {
      if (p.time !== undefined && p.time > last) last = p.time;
      return (last - stats.start!) / 3_600_000;
    });
  }, [points, axis, units, stats.start]);

  // y values in display units, with gaps in elevation filled from neighbours.
  const ys = useMemo(() => {
    if (!hasEle) return points.map(() => 0);
    const f = eleFactor(units);
    const out: number[] = new Array(points.length);
    let last = points.find((p) => p.ele !== undefined)!.ele!;
    points.forEach((p, i) => {
      if (p.ele !== undefined) last = p.ele;
      out[i] = last * f;
    });
    return out;
  }, [points, hasEle, units]);

  const w = Math.max(0, size.w - M.l - M.r);
  const h = Math.max(0, size.h - M.t - M.b);
  const xMax = xs[xs.length - 1] || 1;

  const yScale = useMemo(() => {
    let lo = Math.min(...ys), hi = Math.max(...ys);
    const minSpan = units === 'imperial' ? 100 : 30; // keep flat tracks from looking dramatic
    if (hi - lo < minSpan) {
      const mid = (hi + lo) / 2;
      lo = mid - minSpan / 2;
      hi = mid + minSpan / 2;
    }
    const step = niceStep((hi - lo) / Math.max(2, Math.floor(h / 36)));
    return { lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step, step };
  }, [ys, h, units]);

  const sx = (x: number) => M.l + (x / xMax) * w;
  const sy = (y: number) => M.t + h - ((y - yScale.lo) / (yScale.hi - yScale.lo || 1)) * h;

  const paths = useMemo(() => {
    if (w <= 0 || h <= 0 || points.length === 0) return null;
    const stride = Math.max(1, Math.floor(points.length / (w * 2)));
    let line = '';
    for (let i = 0; i < points.length; i += stride) line += `${line ? 'L' : 'M'}${sx(xs[i]).toFixed(1)},${sy(ys[i]).toFixed(1)}`;
    const n = points.length - 1;
    line += `L${sx(xs[n]).toFixed(1)},${sy(ys[n]).toFixed(1)}`;
    const area = `${line}L${sx(xs[n]).toFixed(1)},${M.t + h}L${sx(xs[0]).toFixed(1)},${M.t + h}Z`;
    return { line, area };
    // sx/sy are derived from the listed values.
  }, [points, xs, ys, w, h, yScale, xMax]);

  const yTicks = range(yScale.lo, yScale.hi, yScale.step);
  const xTicks = axis === 'distance' ? range(0, xMax, niceStep(xMax / Math.max(2, Math.floor(w / 90)))) : timeTicks(xMax, w);

  const scrubTo = (clientX: number, rect: DOMRect) => {
    const x = ((clientX - rect.left - M.l) / w) * xMax;
    useScrub.getState().set(obj.id, nearest(xs, x), 'chart');
  };
  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    // Mouse scrubs on hover; touch and pen scrub while pressed.
    if (e.pointerType === 'mouse' || e.buttons) scrubTo(e.clientX, e.currentTarget.getBoundingClientRect());
  };
  const onKey = (e: KeyboardEvent) => {
    const step = Math.max(1, Math.round(points.length / 200)) * (e.shiftKey ? 10 : 1);
    const cur = index ?? -1;
    const next =
      e.key === 'ArrowRight' ? cur + step : e.key === 'ArrowLeft' ? cur - step : e.key === 'Home' ? 0 : e.key === 'End' ? points.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    useScrub.getState().set(obj.id, Math.max(0, Math.min(points.length - 1, next)), 'chart');
  };

  const pt = index !== null ? points[index] : undefined;
  const speed = index !== null && hasTime ? speedAt(points, index) : undefined;

  return (
    <section className="bottom-panel elevation-panel" aria-label={`Elevation profile for ${obj.name}`}>
      <header className="ep-header">
        <div className="ep-title">
          <span className="ep-swatch" style={{ background: obj.color }} />
          <strong>{obj.name}</strong>
        </div>
        <dl className="ep-readout">
          {pt ? (
            <>
              <Stat label="Distance" value={formatDistance(pt.dist, units)} />
              {pt.ele !== undefined && <Stat label="Elevation" value={formatElevation(pt.ele, units)} />}
              {pt.time !== undefined && <Stat label="Time" value={formatClock(pt.time)} />}
              {pt.time !== undefined && stats.start !== undefined && (
                <Stat label="Elapsed" value={formatElapsed(pt.time - stats.start)} />
              )}
              {speed !== undefined && <Stat label="Speed" value={formatSpeed(speed, units)} />}
            </>
          ) : (
            <>
              <Stat label="Distance" value={formatDistance(stats.distance, units)} />
              {stats.gain !== undefined && <Stat label="Gain" value={formatElevation(stats.gain, units)} />}
              {stats.maxEle !== undefined && <Stat label="High point" value={formatElevation(stats.maxEle, units)} />}
              {stats.totalTime !== undefined && <Stat label="Time" value={formatDuration(stats.totalTime)} />}
              <span className="ep-hint">Hover or drag along the profile</span>
            </>
          )}
        </dl>
        <div className="ep-controls">
          {hasTime && (
            <div className="segmented" role="group" aria-label="Horizontal axis">
              {(['distance', 'time'] as const).map((a) => (
                <button key={a} className={axis === a ? 'on' : ''} onClick={() => setAxis(a)}>
                  {a === 'distance' ? 'Distance' : 'Time'}
                </button>
              ))}
            </div>
          )}
          <button className="icon-button" title="Close profile" onClick={() => setSettings({ profileOpen: false })}>
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="ep-chart" ref={box}>
        {size.w > 0 && (
          <svg
            width={size.w}
            height={size.h}
            tabIndex={0}
            role="slider"
            aria-label="Position along track"
            aria-valuemin={0}
            aria-valuemax={points.length - 1}
            aria-valuenow={index ?? 0}
            aria-valuetext={pt ? formatDistance(pt.dist, units) : undefined}
            onPointerDown={onPointer}
            onPointerMove={onPointer}
            onKeyDown={onKey}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={obj.color} stopOpacity={0.45} />
                <stop offset="100%" stopColor={obj.color} stopOpacity={0.05} />
              </linearGradient>
            </defs>
            {yTicks.map((v) => (
              <g key={v} className="tick">
                <line x1={M.l} x2={M.l + w} y1={sy(v)} y2={sy(v)} />
                <text x={M.l - 8} y={sy(v)} dy="0.32em" textAnchor="end">
                  {hasEle ? `${v.toLocaleString()}` : ''}
                </text>
              </g>
            ))}
            {hasEle && (
              <text className="axis-unit" x={M.l - 8} y={M.t + h + 16} textAnchor="end">
                {eleUnit(units)}
              </text>
            )}
            {xTicks.map((v, i) => (
              <text key={v} className="tick" x={sx(v)} y={M.t + h + 16} textAnchor={i === 0 ? 'start' : 'middle'}>
                {axis === 'distance' ? `${+v.toFixed(2)} ${i === 0 ? '' : distUnit(units)}` : formatHours(v)}
              </text>
            ))}
            {paths && hasEle && <path d={paths.area} fill={`url(#${gradientId})`} />}
            {paths && <path d={paths.line} fill="none" stroke={obj.color} strokeWidth={2} strokeLinejoin="round" />}
            {!hasEle && (
              <text className="ep-empty" x={M.l + w / 2} y={M.t + h / 2 - 14} textAnchor="middle">
                This track has no elevation data
              </text>
            )}
            {pt && (
              <g className="ep-cursor">
                <line x1={sx(xs[index!])} x2={sx(xs[index!])} y1={M.t} y2={M.t + h} />
                <circle cx={sx(xs[index!])} cy={sy(ys[index!])} r={5} fill={obj.color} />
              </g>
            )}
          </svg>
        )}
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="ep-stat">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Index of the value in a sorted array nearest to x. */
function nearest(xs: number[], x: number): number {
  let lo = 0, hi = xs.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < x) lo = mid;
    else hi = mid;
  }
  return Math.abs(xs[lo] - x) <= Math.abs(xs[hi] - x) ? lo : hi;
}

function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}

function range(lo: number, hi: number, step: number): number[] {
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

const TIME_STEPS_H = [1 / 60, 5 / 60, 10 / 60, 15 / 60, 0.5, 1, 2, 3, 6, 12, 24];
function timeTicks(maxH: number, w: number): number[] {
  const want = maxH / Math.max(2, Math.floor(w / 90));
  const step = TIME_STEPS_H.find((s) => s >= want) ?? Math.ceil(want / 24) * 24;
  return range(0, maxH, step);
}

const formatHours = (h: number) => {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};
