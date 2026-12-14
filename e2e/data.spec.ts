import { readFileSync, writeFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
import { test, expect, fixture, type App } from './fixtures';

/** Data management (Phase 1): tags, the filter, multi-select and batch actions, import and export. */

type Hooks = {
  waymark: {
    useObjects: { getState(): { objects: { name: string; tags: string[]; color: string }[]; tags: { id: string; name: string }[] } };
  };
};

/** Each object's tag names, by object name. */
function tagsByName(app: App) {
  return app.page.evaluate(() => {
    const { objects, tags } = (window as unknown as Hooks).waymark.useObjects.getState();
    const name = (id: string) => tags.find((t) => t.id === id)?.name;
    return Object.fromEntries(objects.map((o) => [o.name, o.tags.map(name).sort()]));
  });
}

async function addTag(app: App, tag: string) {
  const input = app.page.getByRole('textbox', { name: 'Add a tag' });
  await input.fill(tag);
  await input.press('Enter');
}

test('tags an item, then hides that tag with the filter', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx');
  // The import opened the track; tag it, creating the tag.
  await addTag(app, 'Day hikes');
  await expect(page.locator('.tag-picker .tag-chip')).toHaveText(['Day hikes']);
  await app.backToList();
  await expect(app.row('Skyline Trail Loop')).toContainText('Day hikes');

  await page.getByRole('button', { name: 'Tags and filter' }).click();
  await expect(page.locator('.tag-row')).toHaveCount(2); // the tag, and Untagged
  await page.getByRole('button', { name: 'Hide Day hikes' }).click();
  await expect(page.locator('.filter-status')).toContainText('Showing 2 of 3');
  await page.locator('.detail-nav button').click();

  // Out of the list (and off the map), but the list says so and can show it, with the reason.
  await expect(app.rows()).toHaveCount(2);
  await expect(page.locator('.list-bar')).toContainText('Showing 2 of 3');
  await page.getByRole('button', { name: 'List them' }).click();
  await expect(app.row('Skyline Trail Loop')).toContainText('Tagged “Day hikes”, which is hidden');
  await app.row('Skyline Trail Loop').locator('.object-main').click();
  await expect(page.locator('.hidden-reason')).toContainText('Tagged “Day hikes”, which is hidden');
  // Hidden paths don't show their profile.
  await expect(app.chart()).toHaveCount(0);

  // Showing only the untagged items hides the track too, for a different reason.
  await page.getByRole('button', { name: 'Change the filter' }).click();
  await page.getByRole('button', { name: 'Hide Day hikes' }).click();
  await page.getByRole('button', { name: 'Show only Untagged' }).click();
  await expect(page.locator('.filter-status')).toContainText('Showing 2 of 3');
  await page.getByRole('button', { name: 'Reset filter' }).click();
  await expect(page.locator('.filter-status')).toContainText('Showing 3 of 3');
});

test('manages tags: rename, merge into an existing tag, delete, with undo', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx');
  await addTag(app, 'Hiking');
  await app.backToList();
  await app.row('Panorama Point').locator('.object-main').click();
  await addTag(app, 'hikes');
  await app.backToList();

  await page.getByRole('button', { name: 'Tags and filter' }).click();
  // Renaming "hikes" to an existing name offers to merge.
  await page.locator('.tag-row', { hasText: 'hikes' }).locator('.tag-name').dblclick();
  await page.getByRole('textbox', { name: 'Rename tag hikes' }).fill('hiking');
  await expect(page.locator('.rename-conflict')).toContainText('“Hiking” exists');
  await page.getByRole('button', { name: 'Merge into it' }).click();
  await expect(page.locator('.tag-row .tag-name')).toHaveText(['Hiking', 'Untagged']);
  expect(await tagsByName(app)).toMatchObject({ 'Skyline Trail Loop': ['Hiking'], 'Panorama Point': ['Hiking'] });

  await page.locator('.tag-row', { hasText: 'Hiking' }).getByRole('button', { name: 'Tag options' }).click();
  await page.getByRole('button', { name: 'Delete tag' }).click();
  expect(await tagsByName(app)).toMatchObject({ 'Skyline Trail Loop': [], 'Panorama Point': [] });
  await app.toasts().getByRole('button', { name: 'Undo' }).click();
  expect(await tagsByName(app)).toMatchObject({ 'Skyline Trail Loop': ['Hiking'], 'Panorama Point': ['Hiking'] });
});

test('selects a range of items and tags them all in one undo step', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx');
  await app.backToList();
  // Cmd/Ctrl-click one, Shift-click another: the range between them is selected.
  await app.row('Skyline Trail Loop').locator('.object-main').click({ modifiers: ['ControlOrMeta'] });
  // The list is newest first: the track, then Paradise trailhead, then Panorama Point.
  await app.row('Panorama Point').locator('.object-main').click({ modifiers: ['Shift'] });
  await expect(page.locator('.batch-bar')).toContainText('3 selected');

  await page.locator('.batch-bar').getByRole('button', { name: 'Tag' }).click();
  const input = page.getByRole('textbox', { name: 'Add a tag to all' });
  await input.fill('Rainier');
  await input.press('Enter');
  await expect(page.locator('.batch-present')).toContainText('Rainier');
  expect(Object.values(await tagsByName(app))).toEqual([['Rainier'], ['Rainier'], ['Rainier']]);

  await page.keyboard.press('Escape'); // closes the tag menu
  await page.keyboard.press('Escape'); // leaves selection
  await expect(page.locator('.batch-bar')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  expect(Object.values(await tagsByName(app))).toEqual([[], [], []]);
});

test('selection mode (as on a phone): tap to select, then hide and delete', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx');
  await app.backToList();
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await app.row('Panorama Point').locator('.object-main').click();
  await app.row('Paradise trailhead').locator('.object-main').click();
  await expect(page.locator('.batch-bar')).toContainText('2 selected');
  await page.locator('.batch-bar').getByRole('button', { name: 'Hide' }).click();
  await expect(page.locator('.list-bar')).toContainText('Showing 1 of 3');
  await page.getByRole('button', { name: 'Delete selected' }).click();
  expect(await app.names()).toEqual(['Skyline Trail Loop']);
  await app.toasts().getByRole('button', { name: 'Undo' }).click();
  expect(await app.names()).toEqual(['Skyline Trail Loop', 'Panorama Point', 'Paradise trailhead']);
});

test('Shift-drag on the map selects what is in the box', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx');
  await app.backToList();
  const box = (await page.locator('.map').boundingBox())!;
  await page.waitForTimeout(1200); // the import's zoom-to animation
  await page.keyboard.down('Shift');
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await page.mouse.move(box.x + box.width - 5, box.y + box.height - 5, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(page.locator('.batch-bar')).toContainText('3 selected');
});

test('imports KML and GeoJSON, with folders and tags as tags', async ({ app, page }) => {
  await app.open();
  await app.import('camps.kml', 'peaks.geojson');
  await expect(app.toast('Imported 5 items')).toBeVisible();
  await expect(app.toast('skipped 1 area')).toBeVisible();
  expect(await tagsByName(app)).toEqual({
    'Lake camp': ['Camps'],
    'Ridge camp': ['Camps'],
    'Ridge walk': ['Hikes'],
    'Pinnacle Peak': ['Summits'],
    'Pinnacle approach': [],
  });
  const ridge = await page.evaluate(() => (window as unknown as Hooks).waymark.useObjects.getState().objects.find((o) => o.name === 'Ridge walk')!);
  expect(ridge).toMatchObject({ type: 'track', color: '#c92a2a', summary: { pointCount: 3 } });
  // Several items came in: they're selected, ready to tag.
  await expect(page.locator('.batch-bar')).toContainText('5 selected');
});

test('imports a zip, tagging items with its folders, and skips what is already there', async ({ app, page }, info) => {
  const zip = info.outputPath('trip.zip');
  writeFileSync(
    zip,
    zipSync({
      'Rainier/2024/skyline.gpx': readFileSync(fixture('skyline.gpx')),
      'Rainier/peaks.geojson': readFileSync(fixture('peaks.geojson')),
      'Rainier/readme.txt': strToU8('not map data'),
      '__MACOSX/Rainier/._skyline.gpx': strToU8('junk'),
    }),
  );
  await app.open();
  await page.setInputFiles('input[type=file]', zip);
  await expect(app.toast('Imported 5 items')).toBeVisible();
  const tags = await tagsByName(app);
  expect(tags['Skyline Trail Loop']).toEqual(['2024', 'Rainier']);
  expect(tags['Pinnacle Peak']).toEqual(['Rainier', 'Summits']);

  await page.setInputFiles('input[type=file]', zip);
  await expect(app.toast('Nothing new to import (skipped 5 already in your library)')).toBeVisible();
  expect(await app.names()).toHaveLength(5);
});

test('exports GPX with tags, which come back on import', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx');
  await addTag(app, 'Favorites');
  const download = page.waitForEvent('download');
  await page.locator('.detail-actions').getByRole('button', { name: 'Export' }).click();
  await page.getByRole('button', { name: /^GPX/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Skyline Trail Loop.gpx');
  const path = await file.path();
  const gpx = readFileSync(path, 'utf8');
  expect(gpx).toContain('<wm:tag>Favorites</wm:tag>');
  expect(gpx.match(/<trkpt /g)).toHaveLength(656);

  // Into a fresh library: the tag comes back with it.
  await page.evaluate(() => indexedDB.deleteDatabase('waymark'));
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await app.ready();
  await page.setInputFiles('input[type=file]', { name: 'export.gpx', mimeType: 'application/gpx+xml', buffer: readFileSync(path) });
  await expect(app.toasts()).toContainText('Imported 1 item');
  expect(await tagsByName(app)).toEqual({ 'Skyline Trail Loop': ['Favorites'] });
});

test('backs up the whole library and restores it', async ({ app, page }) => {
  await app.open();
  await app.import('skyline.gpx', 'camps.kml');
  await app.backToList();
  await page.getByRole('button', { name: 'Settings' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up everything…' }).click();
  const backup = await (await download).path();
  const before = await tagsByName(app);

  // Delete everything, then restore.
  await page.evaluate(() => {
    const s = (window as unknown as { waymark: { useObjects: { getState(): { objects: { id: string }[]; removeObjects(ids: string[]): void } } } }).waymark.useObjects.getState();
    s.removeObjects(s.objects.map((o) => o.id));
  });
  expect(await app.names()).toEqual([]);
  await page.getByRole('button', { name: 'Settings' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Restore from a backup…' }).click();
  await (await chooser).setFiles({ name: 'waymark-backup.json.gz', mimeType: 'application/gzip', buffer: readFileSync(backup) });
  await expect(app.toast('6 added')).toBeVisible();
  expect(await tagsByName(app)).toEqual(before);
  // Paths come back with their points.
  await app.row('Skyline Trail Loop').locator('.object-main').click();
  await expect(page.locator('.track-detail')).toContainText('656 points');
  await expect(app.chart()).toBeVisible();

  // Restoring again changes nothing.
  await app.backToList();
  await page.getByRole('button', { name: 'Settings' }).click();
  const chooser2 = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Restore from a backup…' }).click();
  await (await chooser2).setFiles({ name: 'waymark-backup.json.gz', mimeType: 'application/gzip', buffer: readFileSync(backup) });
  await expect(app.toast('0 added, 6 already here')).toBeVisible();
});

test('sorts the list', async ({ app, page }) => {
  await app.open();
  await app.import('camps.kml');
  await app.backToList(); // the import opened its only path
  const names = () => page.locator('.object-row .object-name').allTextContents();
  // Recently added first, by default.
  expect(await names()).toEqual(['Ridge walk', 'Ridge camp', 'Lake camp']);
  await page.getByRole('button', { name: 'Sort' }).click();
  await page.getByRole('menuitemradio', { name: 'Name' }).click();
  expect(await names()).toEqual(['Ridge walk', 'Lake camp', 'Ridge camp']);
});
