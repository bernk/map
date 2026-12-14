import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeoPoint } from './types';

/**
 * The store and database together, against an in-memory IndexedDB. Each test gets a fresh database
 * and fresh module state (the store holds the open library as a singleton).
 */
type StoreModule = typeof import('./store');
let S: StoreModule;

const track = (name: string, n = 50): { type: 'track'; name: string; segments: GeoPoint[][] } => ({
  type: 'track',
  name,
  segments: [Array.from({ length: n }, (_, i) => ({ lat: 46.8 + i * 1e-4, lon: -121.7, ele: 1500 + i, time: 1e12 + i * 1000 }))],
});
const waypoint = (name: string) => ({ type: 'waypoint' as const, name, lat: 46.8, lon: -121.7 });

async function freshStore() {
  vi.resetModules();
  S = await import('./store');
  await S.openLibrary();
  return S;
}

/** Simulates closing and reopening the app: new module state, same database. */
async function reopen() {
  await S.flushWrites();
  S.getLibrary()?.close();
  return freshStore();
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  await freshStore();
});

describe('storage', () => {
  it('keeps added objects, with their points, across a reload', async () => {
    const [t] = S.useObjects.getState().addObjects([track('Skyline'), waypoint('Camp')]);
    await reopen();
    const { objects } = S.useObjects.getState();
    expect(objects.map((o) => o.name)).toEqual(['Skyline', 'Camp']);
    expect(objects[0]).toMatchObject({ type: 'track', tags: [], summary: { pointCount: 50 } });
    const points = await S.getLibrary()!.loadPoints(t.id);
    expect(points![0]).toHaveLength(50);
    expect(points![0][3]).toEqual({ lat: 46.8 + 3e-4, lon: -121.7, ele: 1503, time: 1e12 + 3000 });
  });

  it('records deletes instead of erasing them', async () => {
    const [a, b] = S.useObjects.getState().addObjects([waypoint('A'), waypoint('B')]);
    S.useObjects.getState().removeObjects([a.id]);
    await reopen();
    expect(S.useObjects.getState().objects.map((o) => o.id)).toEqual([b.id]);
    const deleted = await S.getLibrary()!.loadDeleted();
    expect(deleted).toHaveLength(1);
    expect(deleted[0]).toMatchObject({ id: a.id, name: 'A' });
    expect(deleted[0].deletedAt).toBeGreaterThan(0);
  });

  it('stamps updatedAt on every change', async () => {
    const [a] = S.useObjects.getState().addObjects([waypoint('A')]);
    await new Promise((r) => setTimeout(r, 5));
    S.useObjects.getState().updateObject(a.id, { name: 'A2' });
    const after = S.useObjects.getState().objects[0];
    expect(after.updatedAt).toBeGreaterThan(a.updatedAt);
    expect(after.createdAt).toBe(a.createdAt);
  });
});

describe('undo and redo', () => {
  it('undoes and redoes a delete, durably', async () => {
    const [a] = S.useObjects.getState().addObjects([waypoint('A')]);
    S.useObjects.getState().select(a.id);
    S.useObjects.getState().removeObjects([a.id]);
    expect(S.useObjects.getState().objects).toHaveLength(0);
    expect(S.useObjects.getState().selectedId).toBeNull();
    S.history.undo();
    expect(S.useObjects.getState().objects.map((o) => o.name)).toEqual(['A']);
    await reopen();
    expect(S.useObjects.getState().objects.map((o) => o.name)).toEqual(['A']);
  });

  it('puts a restored object back in its place', () => {
    const [, b] = S.useObjects.getState().addObjects([waypoint('A'), waypoint('B'), waypoint('C')]);
    S.useObjects.getState().removeObjects([b.id]);
    S.history.undo();
    expect(S.useObjects.getState().objects.map((o) => o.name)).toEqual(['A', 'B', 'C']);
  });

  it('undoes an import as one step', () => {
    S.useObjects.getState().addObjects([track('T'), waypoint('W')]);
    expect(S.useHistory.getState().undo).toHaveLength(1);
    S.history.undo();
    expect(S.useObjects.getState().objects).toHaveLength(0);
    S.history.redo();
    expect(S.useObjects.getState().objects).toHaveLength(2);
  });

  it('makes a batch edit one step', () => {
    const objs = S.useObjects.getState().addObjects(Array.from({ length: 1000 }, (_, i) => waypoint(`W${i}`)));
    const t0 = performance.now();
    S.useObjects.getState().setVisible(objs.map((o) => o.id), false);
    expect(performance.now() - t0).toBeLessThan(300);
    expect(S.useObjects.getState().objects.every((o) => !o.visible)).toBe(true);
    S.history.undo();
    expect(S.useObjects.getState().objects.every((o) => o.visible)).toBe(true);
  });

  it('merges typing in one field into one step, until the field is left', () => {
    const [a] = S.useObjects.getState().addObjects([waypoint('A')]);
    const type = (name: string) => S.useObjects.getState().updateObject(a.id, { name }, { coalesce: `name:${a.id}` });
    type('Ab');
    type('Abc');
    S.history.seal();
    type('Abcd');
    expect(S.useHistory.getState().undo.map((e) => e.label)).toEqual(['Import “A”', 'Rename', 'Rename']);
    S.history.undo();
    expect(S.useObjects.getState().objects[0].name).toBe('Abc');
    S.history.undo();
    expect(S.useObjects.getState().objects[0].name).toBe('A');
  });

  it('clears redo after a new edit', () => {
    const [a] = S.useObjects.getState().addObjects([waypoint('A')]);
    S.useObjects.getState().updateObject(a.id, { color: '#000000' });
    S.history.undo();
    expect(S.useHistory.getState().redo).toHaveLength(1);
    S.useObjects.getState().updateObject(a.id, { name: 'B' });
    expect(S.useHistory.getState().redo).toHaveLength(0);
  });

  it("doesn't record edits that change nothing", () => {
    const [a] = S.useObjects.getState().addObjects([waypoint('A')]);
    S.useObjects.getState().updateObject(a.id, { name: 'A' });
    expect(S.useHistory.getState().undo).toHaveLength(1);
  });
});

describe('migration from the first version', () => {
  async function seedV1(objects: unknown[]) {
    // What idb-keyval + zustand persist wrote: a JSON string under 'waymark-objects'.
    await new Promise<void>((resolve, reject) => {
      const r = indexedDB.open('keyval-store');
      r.onupgradeneeded = () => r.result.createObjectStore('keyval');
      r.onsuccess = () => {
        const tx = r.result.transaction('keyval', 'readwrite');
        tx.objectStore('keyval').put(JSON.stringify({ state: { objects }, version: 1 }), 'waymark-objects');
        tx.oncomplete = () => (r.result.close(), resolve());
        tx.onerror = () => reject(tx.error);
      };
    });
  }

  const v1 = [
    { id: 't1', type: 'track', name: 'Mackay', visible: true, color: '#e8590c', createdAt: 100, sourceFile: 'm.gpx', segments: [[{ lat: 1, lon: 2, ele: 3, time: 4 }, { lat: 1.001, lon: 2, ele: 13, time: 5000 }]] },
    { id: 'r1', type: 'route', name: 'Plan', visible: false, color: '#1c7ed6', createdAt: 200, points: [{ lat: 1, lon: 2 }, { lat: 1.01, lon: 2.01 }] },
    { id: 'w1', type: 'waypoint', name: 'Camp', visible: true, color: '#2f9e44', createdAt: 300, notes: 'Water', lat: 1, lon: 2, ele: 5 },
  ];

  it('carries everything over, once', async () => {
    globalThis.indexedDB = new IDBFactory();
    await seedV1(v1);
    await freshStore();
    const { objects } = S.useObjects.getState();
    expect(objects.map((o) => [o.id, o.type, o.name, o.visible])).toEqual([
      ['t1', 'track', 'Mackay', true],
      ['r1', 'route', 'Plan', false],
      ['w1', 'waypoint', 'Camp', true],
    ]);
    expect(objects[0]).toMatchObject({ tags: [], updatedAt: 100, sourceFile: 'm.gpx', summary: { pointCount: 2 } });
    expect(objects[2]).toMatchObject({ notes: 'Water', lat: 1, lon: 2, ele: 5 });
    expect(await S.getLibrary()!.loadPoints('t1')).toEqual(v1[0].segments);
    expect(await S.getLibrary()!.loadPoints('r1')).toEqual([v1[1].points]);

    // Deleting a migrated object must not bring it back on the next start.
    S.useObjects.getState().removeObjects(['w1']);
    await reopen();
    expect(S.useObjects.getState().objects.map((o) => o.id)).toEqual(['t1', 'r1']);
  });

  it('works when there was no previous version, without creating its database', async () => {
    expect(S.useObjects.getState().objects).toEqual([]);
    const dbs = await indexedDB.databases();
    expect(dbs.map((d) => d.name)).toEqual(['waymark']);
  });
});

describe('startup snapshot', () => {
  it('is used when current, and gives the same library', async () => {
    S.useObjects.getState().addObjects([track('T'), waypoint('W')]);
    await S.flushWrites();
    await S.saveSnapshot();
    await reopen();
    const loaded = await S.getLibrary()!.load();
    expect(loaded.fromSnapshot).toBe(true);
    expect(S.useObjects.getState().objects.map((o) => o.name)).toEqual(['T', 'W']);
    expect(S.useObjects.getState().objects[0]).toMatchObject({ type: 'track', summary: { pointCount: 50 } });
  });

  it('is ignored once anything has been written after it', async () => {
    const [a] = S.useObjects.getState().addObjects([waypoint('A')]);
    await S.flushWrites();
    await S.saveSnapshot();
    S.useObjects.getState().updateObject(a.id, { name: 'A2' });
    S.useObjects.getState().addObjects([waypoint('B')]);
    // Closed before a new snapshot was saved (e.g. the app was killed).
    await reopen();
    expect(S.useObjects.getState().objects.map((o) => o.name)).toEqual(['A2', 'B']);
  });

  it("isn't saved by a tab that missed another tab's write", async () => {
    S.useObjects.getState().addObjects([waypoint('A')]);
    await S.flushWrites();
    const mine = S.getLibrary()!;
    // Another tab writes directly (its broadcast hasn't arrived here).
    const { Library } = await import('../data/db');
    const other = await Library.open();
    await other.load();
    other.write([{ ...S.useObjects.getState().objects[0], name: 'Changed elsewhere', updatedAt: Date.now() }]);
    await other.flush();
    expect(await mine.saveSnapshot([], [])).toBe(false);
    other.close();
  });
});

describe('database versions', () => {
  it('makes a tab with an older connection stop writing when a newer version opens', async () => {
    // Simulate an old tab holding a version-1 connection.
    globalThis.indexedDB = new IDBFactory();
    const old = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open('waymark', 1);
      r.onupgradeneeded = () => {
        for (const name of ['objects', 'paths', 'tags']) r.result.createObjectStore(name, { keyPath: 'id' });
        r.result.createObjectStore('meta');
      };
      r.onsuccess = () => resolve(r.result);
    });
    let closedOld = false;
    old.onversionchange = () => {
      closedOld = true;
      old.close();
    };
    await freshStore();
    expect(closedOld).toBe(true);
    expect(S.useObjects.getState().storageError).toBeNull();
  });
});

describe('tags', () => {
  const tagNames = (id: string) => {
    const { objects, tags } = S.useObjects.getState();
    const o = objects.find((x) => x.id === id)!;
    return o.tags.map((t) => tags.find((x) => x.id === t)!.name);
  };

  it('tags objects by name, reusing tags whatever the case, in one undo step', async () => {
    const { addObjects, editTags } = S.useObjects.getState();
    const [a, b] = addObjects([waypoint('A'), waypoint('B')]);
    editTags([a.id, b.id], { addNames: ['Camping', ' camping ', 'Trip 2024'] });
    expect(S.useObjects.getState().tags.map((t) => t.name)).toEqual(['Camping', 'Trip 2024']);
    expect(tagNames(a.id)).toEqual(['Camping', 'Trip 2024']);
    expect(S.useHistory.getState().undo.at(-1)!.label).toBe('Tag 2 items “Camping”, “Trip 2024”');

    S.history.undo();
    expect(S.useObjects.getState().tags).toEqual([]);
    expect(tagNames(a.id)).toEqual([]);
    S.history.redo();
    expect(tagNames(b.id)).toEqual(['Camping', 'Trip 2024']);
    await reopen();
    expect(tagNames(b.id)).toEqual(['Camping', 'Trip 2024']);
  });

  it('removes tags from objects', () => {
    const { addObjects, editTags, createTag } = S.useObjects.getState();
    const t = createTag('Old');
    const [a] = addObjects([{ ...waypoint('A'), tags: [t.id] }]);
    S.useObjects.getState().editTags([a.id], { remove: [t.id] });
    expect(tagNames(a.id)).toEqual([]);
    expect(editTags([a.id], { remove: [t.id] })).toBeUndefined(); // nothing to do
  });

  it('deleting a tag takes it off every object, and undo puts it back', async () => {
    const { addObjects, createTag } = S.useObjects.getState();
    const t = createTag('Old');
    const keep = createTag('Keep');
    const [a, b] = addObjects([{ ...waypoint('A'), tags: [t.id, keep.id] }, { ...waypoint('B'), tags: [t.id] }]);
    S.useObjects.getState().deleteTags([t.id]);
    expect(S.useObjects.getState().tags.map((x) => x.name)).toEqual(['Keep']);
    expect(tagNames(a.id)).toEqual(['Keep']);
    expect(tagNames(b.id)).toEqual([]);
    await reopen();
    expect(S.useObjects.getState().tags.map((x) => x.name)).toEqual(['Keep']);
    expect(tagNames(a.id)).toEqual(['Keep']);
  });

  it('undoes a tag delete', () => {
    const { addObjects, createTag } = S.useObjects.getState();
    const t = createTag('Old');
    const [a] = addObjects([{ ...waypoint('A'), tags: [t.id] }]);
    S.useObjects.getState().deleteTags([t.id]);
    S.history.undo();
    expect(tagNames(a.id)).toEqual(['Old']);
  });

  it('merges tags', () => {
    const { addObjects, createTag } = S.useObjects.getState();
    const hike = createTag('Hike'), hiking = createTag('hiking'), other = createTag('Other');
    const [a, b] = addObjects([{ ...waypoint('A'), tags: [hiking.id, other.id] }, { ...waypoint('B'), tags: [hike.id, hiking.id] }]);
    S.useObjects.getState().mergeTags([hiking.id], hike.id);
    expect(S.useObjects.getState().tags.map((x) => x.name)).toEqual(['Hike', 'Other']);
    expect(tagNames(a.id)).toEqual(['Other', 'Hike']);
    expect(tagNames(b.id)).toEqual(['Hike']);
    expect(S.useHistory.getState().undo.at(-1)!.label).toBe('Merge tag “hiking” into “Hike”');
  });

  it('renames and recolors tags; creating an existing name returns that tag', () => {
    const { createTag, updateTag } = S.useObjects.getState();
    const t = createTag('Ski');
    expect(createTag('SKI').id).toBe(t.id);
    updateTag(t.id, { name: 'Skiing ' });
    updateTag(t.id, { color: '#000000' });
    expect(S.useObjects.getState().tags[0]).toMatchObject({ name: 'Skiing', color: '#000000' });
    updateTag(t.id, { name: '  ' }); // a blank name is ignored
    expect(S.useObjects.getState().tags[0].name).toBe('Skiing');
  });

  it('creates tags named by imported objects, shared across the batch', () => {
    const added = S.useObjects.getState().addObjects([
      { ...waypoint('A'), tagNames: ['Trip'] },
      { ...track('T'), tagNames: ['trip', 'Day 1'] },
    ]);
    expect(S.useObjects.getState().tags.map((t) => t.name)).toEqual(['Trip', 'Day 1']);
    expect(tagNames(added[1].id)).toEqual(['Trip', 'Day 1']);
    expect('tagNames' in added[0]).toBe(false);
    S.history.undo();
    expect(S.useObjects.getState().tags).toEqual([]);
  });
});
