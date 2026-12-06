import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Think one move further.' })).toBeVisible();
});

// Regression coverage for the game-review presentation fixes:
// - labels follow the documented loss ladder (larger loss never gets a milder label);
// - the legend counts every classification, including "good";
// - label glyphs stay in place (no shake/rotation animation).

async function pauseAnalysis(page: Page) {
  await page.getByRole('checkbox', { name: 'Live analysis' }).uncheck();
}

async function importPgn(page: Page, pgn: string) {
  await page.getByRole('button', { name: 'Import game', exact: true }).click();
  await page.getByLabel('Paste your game notation').fill(pgn);
  await page.getByRole('button', { name: 'Open in workspace' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
}

// Mirrors the non-special-case ladder in src/shared/chess.ts classifyMove.
function ladderLabel(loss: number): string {
  if (loss >= 300) return 'blunder';
  if (loss >= 150) return 'mistake';
  if (loss >= 70) return 'inaccuracy';
  if (loss >= 25) return 'good';
  if (loss >= 10) return 'excellent';
  return 'great';
}

test('labels a review on the documented loss ladder and counts every class in the legend', async ({
  page,
}) => {
  await pauseAnalysis(page);
  await importPgn(page, '1. f3 e5 2. g4 Qh4# 0-1');
  await page.getByRole('button', { name: /Review this game/ }).click();
  await expect(page.getByRole('button', { name: /Review again/ })).toBeVisible();

  const titles = await page
    .locator('.notation-move')
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('title') ?? ''));
  const plain = titles.map((title) => title.match(/^(\w+): (-?\d+) cp estimated loss$/));
  const checked = plain.filter((match): match is RegExpMatchArray => match !== null);
  // The ladder only constrains moves that were not the engine's choice or a special case.
  const constrained = checked.filter(
    ([, label]) => !['best', 'brilliant', 'book', 'miss'].includes(label!),
  );
  expect(constrained.length).toBeGreaterThan(0);
  for (const [, label, loss] of constrained) {
    expect(label, `loss ${loss} cp`).toBe(ladderLabel(Number(loss)));
  }

  const summary = page.locator('.review-summary');
  await expect(summary).toContainText('good');
  await expect(summary).toContainText('excellent');
});

test('keeps blunder glyphs in place without shake or rotation', async ({ page }) => {
  await pauseAnalysis(page);
  await importPgn(page, '1. f3 e5 2. g4 Qh4# 0-1');
  await page.getByRole('button', { name: /Review this game/ }).click();
  await expect(page.getByRole('button', { name: /Review again/ })).toBeVisible();
  const glyph = page.locator('.notation-move.blunder .label-glyph.kind-blunder').first();
  await expect(glyph).toBeVisible();
  // Wait past the pop-in so any residual motion would be visible.
  await page.waitForTimeout(600);
  const motion = await glyph.evaluate((element) => {
    const style = getComputedStyle(element);
    return { names: style.animationName, transform: style.transform };
  });
  expect(motion.names).not.toContain('glyph-shake');
  expect(motion.transform === 'none' || motion.transform.startsWith('matrix(1, 0, 0, 1')).toBe(
    true,
  );
});

test('copies a review summary as Markdown that reports labels without inventing values', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await pauseAnalysis(page);
  await importPgn(page, '1. f3 e5 2. g4 Qh4# 0-1');
  await page.getByRole('button', { name: /Review this game/ }).click();
  await expect(page.getByRole('button', { name: /Review again/ })).toBeVisible();

  await page.getByRole('button', { name: 'Copy review summary', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Copied as Markdown.' })).toBeVisible();

  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('**Game review** (OpenChessLab');
  expect(copied).toContain('White:');
  expect(copied).toContain('Black:');
  expect(copied).toContain('1 brilliant');
  expect(copied).toContain('heuristics');
  expect(copied).not.toMatch(/undefined|NaN/);
});
