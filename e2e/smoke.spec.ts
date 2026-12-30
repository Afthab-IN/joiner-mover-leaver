import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Every test runs against `vite preview`, which serves the same headers as vercel.json,
// so the app is exercised under the production Content Security Policy.

type Watched = Page & { __errors: string[] };

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  (page as Watched).__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect((page as Watched).__errors).toEqual([]);
});

const panel = (page: Page) => page.getByTestId('station-panel');

test('overview explains itself and shows the line status board', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Network status' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Start here/ })).toBeVisible();
  await expect(page.getByText('Severe delays: 5 steps past SLA')).toBeVisible();
  await expect(page.getByText(/Minor delays: 1 blocker/)).toBeVisible();

  await page.getByRole('button', { name: 'Got it, hide this' }).click();
  await expect(page.getByRole('heading', { name: /Start here/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Start here/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'What is this?' }).click();
  await expect(page.getByRole('heading', { name: /Start here/ })).toBeVisible();
});

test('a station on the line map opens its panel and keyboard selection works', async ({ page }) => {
  await page.goto('/cases/JN-0414');
  await expect(panel(page).getByRole('heading', { name: 'Device prep' })).toBeVisible();
  await expect(panel(page).getByText('Laptop backordered at the supplier, ETA Friday')).toBeVisible();

  const station = page.locator('[data-step="identity"]');
  await station.focus();
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('heading', { name: 'Account and mailbox' })).toBeVisible();
  await expect(page).toHaveURL(/step=identity/);
});

test('cutting access for the involuntary leaver clears the critical risk', async ({ page }) => {
  await page.goto('/risk');
  await expect(page.getByRole('link', { name: 'LV-0303' })).toBeVisible();

  await page.goto('/cases/LV-0303');
  await expect(panel(page).getByRole('heading', { name: 'Same-day access cut' })).toBeVisible();
  await expect(panel(page).getByText(/past SLA/)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Complete station' }).click();
  await expect(page.locator('[data-step="access-cut"]')).toHaveClass(/st-done/);

  await expect(page.getByText('step.completed').first()).toBeVisible();
  await expect(page.getByText(/Hash chain verified/)).toBeVisible();

  await page.getByRole('link', { name: 'Risk' }).click();
  await expect(page.getByRole('heading', { name: 'Risk view' })).toBeVisible();
  const leavers = page.getByRole('region', { name: /Leavers with access still open/ });
  await expect(leavers.getByRole('link', { name: 'LV-0303' })).toHaveCount(0);
});

test('a step cannot complete while blocked, and clearing the blocker lets it through', async ({ page }) => {
  await page.goto('/cases/LV-0306?step=access-cut');
  await panel(page).getByLabel('Raise a blocker').fill('Waiting on signed exit letter');
  await panel(page).getByRole('button', { name: 'Raise', exact: true }).click();
  await expect(panel(page).getByText('Waiting on signed exit letter')).toBeVisible();

  await panel(page).getByRole('button', { name: 'Complete station' }).click();
  await expect(panel(page).getByRole('alert')).toContainText('Blocked: Waiting on signed exit letter');

  await panel(page).getByRole('button', { name: 'Clear blocker' }).click();
  await panel(page).getByRole('button', { name: 'Complete station' }).click();
  await expect(page.locator('[data-step="access-cut"]')).toHaveClass(/st-done/);
});

test('mover approvals gate the station, then the diff can be worked', async ({ page }) => {
  await page.goto('/cases/MV-0189?step=approvals');
  await expect(page.getByRole('heading', { name: /Access diff/ })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Complete station' }).click();
  await expect(panel(page).getByRole('alert')).toContainText('approval');

  const approve = panel(page).getByRole('button', { name: 'Approve' });
  const count = await approve.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) await approve.first().click();
  await panel(page).getByRole('button', { name: 'Complete station' }).click();
  await expect(page.locator('[data-step="approvals"]')).toHaveClass(/st-done/);
  await expect(page.getByText('approval.granted').first()).toBeVisible();
});

test('device migration runs stage by stage and records failures', async ({ page }) => {
  await page.goto('/cases/MV-0188');
  const mig = page.getByRole('region', { name: 'Device migration' });
  await mig.getByPlaceholder('What failed?').fill('Profile sync timed out');
  await mig.getByRole('button', { name: 'Record failure' }).click();
  await expect(mig.getByText('Profile sync timed out')).toBeVisible();
  await mig.getByRole('button', { name: /Mark .Profile sign-in. done/ }).click();
  await expect(mig.getByRole('button', { name: /Mark .Apps verified. done/ })).toBeVisible();
});

test('new joiner intake validates and then opens a case on the joiner line', async ({ page }) => {
  await page.goto('/cases');
  await page.getByRole('button', { name: 'Open a new case' }).click();
  await page.getByRole('button', { name: 'Open joiner case' }).click();
  await expect(page.getByText('Enter a first and last name.')).toBeVisible();
  await expect(page.getByLabel('Full name')).toBeFocused();

  await page.getByLabel('Full name').fill('Rowan Achterberg');
  await page.getByLabel('Role', { exact: true }).selectOption({ label: 'Care coordinator' });
  await page.getByLabel('Site', { exact: true }).selectOption({ label: 'Knoxville, TN' });
  await page.getByRole('button', { name: 'Open joiner case' }).click();

  await expect(page).toHaveURL(/\/cases\/JN-\d{4}/);
  await expect(page.getByRole('heading', { name: 'Rowan Achterberg' })).toBeVisible();
  await expect(page.getByText('Joining as Care coordinator')).toBeVisible();
  await expect(page.getByText('joiner.opened')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Rowan Achterberg' })).toBeVisible();
});

test('the demo clock moves SLA timers and reset restores the seed', async ({ page }) => {
  await page.goto('/cases/JN-0415');
  await expect(panel(page).getByText(/Due in 22h 10m/)).toBeVisible();
  await page.getByRole('button', { name: '+1 day' }).click();
  await expect(panel(page).getByText(/past SLA/)).toBeVisible();
  await page.getByRole('button', { name: 'Back to start' }).click();
  await expect(panel(page).getByText(/Due in 22h 10m/)).toBeVisible();

  await panel(page).getByRole('button', { name: 'Complete station' }).click();
  await expect(page.locator('[data-step="hr-confirm"]')).toHaveClass(/st-done/);
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Click again to reset' }).click();
  await expect(page.locator('[data-step="hr-confirm"]')).not.toHaveClass(/st-done/);
});

test('exports download a case file and an audit CSV', async ({ page }) => {
  await page.goto('/cases/LV-0305');
  const [json] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Case JSON' }).click(),
  ]);
  expect(json.suggestedFilename()).toMatch(/LV-0305.*\.json$/);
  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Audit CSV' }).click(),
  ]);
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);

  await page.goto('/risk');
  const [lic] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('region', { name: 'Licence reclaim' }).getByRole('button', { name: /CSV/ }).click(),
  ]);
  expect(lic.suggestedFilename()).toMatch(/licence/);
});

test('print view of a case hides the controls', async ({ page }) => {
  await page.goto('/cases/LV-0303');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Complete station' })).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Victor Caldwell' })).toBeVisible();
});

test('role templates show inheritance and a role change preview', async ({ page }) => {
  await page.goto('/roles/nurse');
  await expect(page.getByRole('heading', { name: 'Registered nurse', level: 2 })).toBeVisible();
  await expect(page.getByText('replaces Chart read only')).toBeVisible();
  await page.getByLabel('Move to').selectOption({ label: 'Clinic manager' });
  await expect(page.getByRole('heading', { name: /^Add/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Remove/ })).toBeVisible();
});

test('people list filters and person page shows the audit trail', async ({ page }) => {
  await page.goto('/people');
  await page.getByRole('searchbox').fill('Victor Caldwell');
  await page.getByRole('link', { name: 'Victor Caldwell' }).click();
  await expect(page.getByRole('heading', { name: 'Victor Caldwell' })).toBeVisible();
  await expect(page.getByText('leaver.opened')).toBeVisible();
});

test('unknown routes show a friendly not-found page', async ({ page }) => {
  await page.goto('/no-such-place');
  await expect(page.getByText('This station is not on the map')).toBeVisible();
  await page.getByRole('link', { name: 'Back to the network' }).click();
  await expect(page.getByRole('heading', { name: 'Network status' })).toBeVisible();
});

test.describe('phone width', () => {
  test.use({ viewport: { width: 375, height: 812 } });
  for (const path of ['/', '/cases', '/cases/MV-0188', '/risk', '/roles', '/people']) {
    test(`no sideways page scroll on ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.locator('main h1').first().waitFor();
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(375);
    });
  }
});

test('the preview server sends the production CSP and the app runs under it', async ({ page }) => {
  const res = await page.goto('/');
  const headers = res?.headers() ?? {};
  expect(headers['content-security-policy']).toContain("script-src 'self'");
  expect(headers['content-security-policy']).toContain("style-src 'self'");
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
  await expect(page.getByRole('heading', { name: 'Network status' })).toBeVisible();
  await page.goto('/cases/MV-0188');
  await expect(page.locator('.metro-svg')).toBeVisible();
});

test('built HTML has no inline scripts, so the strict CSP holds', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)];
  expect(inline).toEqual([]);
  expect(html).not.toMatch(/\sstyle="/);
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
    headers: { headers: { key: string; value: string }[] }[];
  };
  const csp = vercel.headers[0]?.headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toContain('unsafe-inline');
  expect(csp).not.toContain('unsafe-eval');
  expect(csp).toContain("frame-ancestors 'none'");
});
