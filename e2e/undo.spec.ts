import { test, expect } from './fixtures';

test.beforeEach(async ({ app }) => {
  await app.open();
  await app.import('skyline.gpx');
  await app.backToList();
  await expect(app.rows()).toHaveCount(3);
});

test('deleting has no dialog and can be undone from the message', async ({ app, page }) => {
  await app.row('Panorama Point').click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(app.rows()).toHaveCount(2);
  const message = app.toasts().filter({ hasText: 'Deleted “Panorama Point”' });
  await message.getByRole('button', { name: 'Undo' }).click();
  await expect(app.rows()).toHaveCount(3);
  await expect(app.toasts().filter({ hasText: 'Undone: Delete “Panorama Point”' })).toBeVisible();
});

test('keyboard undo and redo', async ({ app, page }) => {
  await app.row('Panorama Point').click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(app.rows()).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(app.rows()).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(app.rows()).toHaveCount(2);
  await page.keyboard.press('Control+y');
  await expect(app.rows()).toHaveCount(2); // nothing left to redo
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(app.rows()).toHaveCount(0); // and the import itself
});

test('typing a name is one undo step, and the header buttons undo and redo', async ({ app, page }) => {
  await app.row('Panorama Point').click();
  const name = page.locator('.name-input');
  await name.fill('');
  await name.pressSequentially('Summit view', { delay: 15 });
  await name.blur();
  const header = page.locator('.app-header');
  const undo = header.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toHaveAttribute('title', /^Undo Rename/);
  await undo.click();
  await expect(name).toHaveValue('Panorama Point');
  await header.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(name).toHaveValue('Summit view');
});

test('hiding and color changes undo too', async ({ app, page }) => {
  await app.row('Skyline Trail Loop').click();
  await page.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show', exact: true })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByRole('button', { name: 'Hide', exact: true })).toBeVisible();
  await page.locator('.swatch').nth(3).click();
  await expect(page.locator('.swatch').nth(3)).toHaveClass(/selected/);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.swatch').nth(3)).not.toHaveClass(/selected/);
});
