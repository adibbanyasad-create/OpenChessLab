import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(isMobile, 'Navigation is covered on the desktop project.');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Think one move further.' })).toBeVisible();
});

test('reads a PGN with variations and shows the tree, NAG, and comment', async ({ page }) => {
  await page.getByRole('button', { name: 'Variation study' }).click();
  await expect(page.getByRole('heading', { name: 'Variation study' })).toBeVisible();
  await page.getByRole('button', { name: 'Read PGN' }).click();
  const tree = page.getByRole('tree', { name: 'Variation tree' });
  await expect(tree.getByRole('button', { name: /^c5/ })).toBeVisible();
  await expect(tree.getByRole('button', { name: /^Nf3/ }).first()).toBeVisible();
  // Scoped to the tree: the PGN textarea also contains this text.
  await expect(tree.getByText('Classical development.', { exact: true })).toBeVisible();
  await expect(page.getByText('No opening book is configured')).toBeVisible();
});

test('reports an illegal move in the study before saving it into the tree', async ({ page }) => {
  await page.getByRole('button', { name: 'Variation study' }).click();
  await page.getByRole('button', { name: 'Read PGN' }).click();
  await page.getByLabel('Add a move from this position').fill('Ke2');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('not legal');
});

test('runs a short engine gauntlet and reports the record and Elo interval', async ({ page }) => {
  await page.getByRole('button', { name: 'Engine gauntlet' }).click();
  await expect(page.getByRole('heading', { name: 'Engine gauntlet' })).toBeVisible();
  await page.getByLabel('Games', { exact: true }).fill('2');
  await page.getByLabel('Move time (ms)').fill('20');
  await page.getByLabel('Max plies per game').fill('20');
  await page.getByRole('button', { name: 'Start match' }).click();
  await expect(page.getByRole('heading', { name: 'Result' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Score for A:')).toBeVisible();
});
