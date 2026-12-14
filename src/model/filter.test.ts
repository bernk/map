import { describe, expect, it } from 'vitest';
import { compileFilter, EMPTY_FILTER, UNTAGGED, type Filter } from './filter';
import type { MapObject, Tag } from './types';

const tag = (id: string): Tag => ({ id, name: id, createdAt: 0, updatedAt: 0 });
const TAGS = ['ski', 'hike', 'old'].map(tag);
const base = { visible: true, color: '#000', createdAt: Date.UTC(2024, 5, 1, 12), updatedAt: 0 };
const wp = (id: string, tags: string[], extra: object = {}) => ({ ...base, id, type: 'waypoint', name: id, tags, lat: 0, lon: 0, ...extra }) as MapObject;
const trk = (id: string, tags: string[], distance: number, start?: number) =>
  ({ ...base, id, type: 'track', name: id, tags, preview: [], summary: { bbox: [0, 0, 0, 0], pointCount: 2, segmentCount: 1, distance, start }, sourceFile: `${id}.gpx` }) as MapObject;

const kinds = (f: Partial<Filter>, o: MapObject) => compileFilter({ ...EMPTY_FILTER, ...f }, TAGS)(o).map((r) => r.kind);

describe('the filter', () => {
  it('shows everything when empty', () => {
    expect(kinds({}, wp('a', []))).toEqual([]);
  });

  it('hides objects with a hidden tag, and hiding wins over showing', () => {
    expect(kinds({ tags: { old: 'hidden' } }, wp('a', ['old']))).toEqual(['hiddenTag']);
    expect(kinds({ tags: { old: 'hidden', ski: 'shown' } }, wp('a', ['ski', 'old']))).toEqual(['hiddenTag']);
    expect(kinds({ tags: { old: 'hidden' } }, wp('a', ['ski']))).toEqual([]);
  });

  it('with shown tags, shows only objects with at least one of them', () => {
    const f = { tags: { ski: 'shown', hike: 'shown' } } as const;
    expect(kinds(f, wp('a', ['hike']))).toEqual([]);
    expect(kinds(f, wp('a', ['old']))).toEqual(['notShown']);
    expect(kinds(f, wp('a', []))).toEqual(['notShown']);
  });

  it('matches untagged objects with the untagged pseudo-tag', () => {
    expect(kinds({ tags: { [UNTAGGED]: 'hidden' } }, wp('a', []))).toEqual(['hiddenTag']);
    expect(kinds({ tags: { [UNTAGGED]: 'shown' } }, wp('a', []))).toEqual([]);
    expect(kinds({ tags: { [UNTAGGED]: 'shown' } }, wp('a', ['ski']))).toEqual(['notShown']);
  });

  it('ignores states of tags that no longer exist', () => {
    expect(kinds({ tags: { gone: 'shown' } }, wp('a', []))).toEqual([]);
  });

  it('filters by type, date, length and file', () => {
    const t = trk('t', [], 5000, new Date(2023, 6, 4, 9).getTime());
    expect(kinds({ hiddenTypes: ['track'] }, t)).toEqual(['type']);
    expect(kinds({ from: '2023-07-04', to: '2023-07-04' }, t)).toEqual([]);
    expect(kinds({ from: '2023-07-05' }, t)).toEqual(['before']);
    expect(kinds({ to: '2023-07-03' }, t)).toEqual(['after']);
    expect(kinds({ minLength: 6000 }, t)).toEqual(['short']);
    expect(kinds({ maxLength: 4000 }, t)).toEqual(['long']);
    expect(kinds({ minLength: 6000 }, wp('w', []))).toEqual([]); // waypoints have no length
    expect(kinds({ file: 'T.GPX' }, t)).toEqual([]);
    expect(kinds({ file: 'other' }, t)).toEqual(['file']);
    // A waypoint without a time is dated by when it was added.
    expect(kinds({ from: '2024-06-02' }, wp('w', []))).toEqual(['before']);
  });
});
