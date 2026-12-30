import { test } from '@playwright/test';

// Writes the README screenshots. Run with `pnpm screenshots`.
const out = (name: string) => `docs/screenshots/${name}.png`;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('network overview', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('heading', { name: 'Network status' }).waitFor();
  await page.getByRole('button', { name: 'Got it, hide this' }).click();
  await page.screenshot({ path: out('network-overview') });
});

test('leaver case on the line map', async ({ page }) => {
  await page.goto('/cases/LV-0303');
  await page.getByTestId('station-panel').waitFor();
  await page.locator('.case-head').evaluate((el) => {
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 12);
  });
  await page.screenshot({ path: out('leaver-case-map') });
});

test('mover access diff and device migration', async ({ page }) => {
  await page.goto('/cases/MV-0188');
  await page.getByRole('heading', { name: /Access diff/ }).evaluate((el) => {
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 16);
  });
  await page.screenshot({ path: out('mover-diff-migration') });
});

test('risk view', async ({ page }) => {
  await page.goto('/risk');
  await page.getByRole('heading', { name: 'Risk view' }).waitFor();
  await page.screenshot({ path: out('risk-view') });
});
