import { AreaChart } from 'lucide-react';
import type { Track } from '../../model/types';
import { useSettings, type Units } from '../../model/settings';
import {
  formatClock,
  formatDate,
  formatDistance,
  formatDuration,
  formatElevation,
  formatShortDate,
  formatSpeed,
} from '../../model/format';
import { trackProfile } from './profile';

export function TrackDetail({ obj }: { obj: Track }) {
  const { stats } = trackProfile(obj);
  const units = useSettings((s) => s.units);
  const profileOpen = useSettings((s) => s.profileOpen);
  const set = useSettings((s) => s.set);

  const movingSpeed =
    stats.movingTime && stats.movingTime > 0 ? stats.distance / (stats.movingTime / 1000) : undefined;

  const cells: [string, string | undefined][] = [
    ['Distance', formatDistance(stats.distance, units)],
    ['Total time', stats.totalTime !== undefined ? formatDuration(stats.totalTime) : undefined],
    ['Moving time', stats.movingTime !== undefined ? formatDuration(stats.movingTime) : undefined],
    ['Moving speed', movingSpeed !== undefined ? formatSpeed(movingSpeed, units) : undefined],
    ['Elevation gain', ele(stats.gain, units)],
    ['Elevation loss', ele(stats.loss, units)],
    ['High point', ele(stats.maxEle, units)],
    ['Low point', ele(stats.minEle, units)],
  ];

  return (
    <div className="track-detail">
      {stats.start !== undefined && (
        <p className="track-when">
          {formatDate(stats.start)}
          <span className="muted">
            {' '}
            · {formatClock(stats.start)} – {formatClock(stats.end!)}
          </span>
        </p>
      )}
      <dl className="stat-grid">
        {cells
          .filter((c): c is [string, string] => c[1] !== undefined)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      <p className="muted small">
        {stats.pointCount.toLocaleString()} points
        {obj.segments.length > 1 && ` in ${obj.segments.length} segments`}
      </p>
      {!profileOpen && (
        <button className="secondary-button" onClick={() => set({ profileOpen: true })}>
          <AreaChart size={16} /> Show elevation profile
        </button>
      )}
    </div>
  );
}

const ele = (m: number | undefined, units: Units) => (m !== undefined ? formatElevation(m, units) : undefined);

export function trackSummary(obj: Track, units: Units): string {
  const { stats } = trackProfile(obj);
  const parts = [formatDistance(stats.distance, units)];
  if (stats.start !== undefined) parts.push(formatShortDate(stats.start));
  return parts.join(' · ');
}
