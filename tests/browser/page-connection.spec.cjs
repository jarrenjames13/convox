const { expect, test } = require('@playwright/test');

async function openPageSettings(page, cutoffAt = '2025-12-31T16:00:00.000Z', backfillPending = false) {
  const pageId = '00000000-0000-4000-8000-000000000301';
  const configuredPage = {
    id: pageId,
    metaPageId: 'synthetic-page',
    name: 'Convox Support',
    category: null,
    connectionStatus: 'UNCHECKED',
    conversationStartDate: '2026-01-01',
    timeZone: 'Asia/Manila',
    cutoffAt,
    hasCredentials: true,
    isActive: backfillPending,
    backfillPending,
  };
  const failure = 'Subscribe the Meta app configured in Convox to these Page webhook events: message_echoes.';
  let connectionStatus = configuredPage.connectionStatus;
  const updates = [];
  const syncRequests = [];

  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/auth/login') {
      return route.fulfill({
        json: {
          accessToken: 'synthetic-page-settings-access',
          refreshToken: 'synthetic-page-settings-refresh',
          tokenType: 'Bearer',
          expiresIn: 900,
          user: {
            id: '00000000-0000-4000-8000-000000000302',
            fullName: 'Page Administrator',
            username: 'page-admin',
            role: 'SUPER_ADMIN',
            isActive: true,
            mustChangePassword: false,
          },
        },
      });
    }
    if (path === '/api/v1/pages/config') {
      return route.fulfill({ json: [{ ...configuredPage, connectionStatus }] });
    }
    if (path === `/api/v1/pages/${pageId}` && route.request().method() === 'PATCH') {
      updates.push(route.request().postDataJSON());
      return route.fulfill({ json: configuredPage });
    }
    if (path === `/api/v1/pages/${pageId}/connection-check`) {
      connectionStatus = 'UNHEALTHY';
      return route.fulfill({
        json: {
          page: { ...configuredPage, connectionStatus },
          verified: false,
          message: failure,
        },
      });
    }
    if (path === `/api/v1/pages/${pageId}/sync` && route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      syncRequests.push(body);
      return route.fulfill({ json: {
        id: 'synthetic-sync-run',
        mode: body.mode,
        status: 'QUEUED',
        createdAt: '2026-01-01T00:00:00.000Z',
      } });
    }
    if (path === '/api/v1/conversations') {
      return route.fulfill({ json: { items: [], total: 0, page: 1, limit: 25 } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto('/login');
  await page.getByLabel('Username or email').fill('page-admin');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await page.getByRole('link', { name: 'Facebook Pages' }).click();
  await page.getByRole('button', { name: /Convox Support/ }).click();
  return { failure, updates, syncRequests };
}

test('lets Super Admins reconcile missed live messages while earlier history is pending', async ({ page }) => {
  const { syncRequests } = await openPageSettings(page, undefined, true);
  await expect(page.getByRole('button', { name: 'Continue history backfill' })).toBeVisible();
  await page.getByRole('button', { name: 'Run reconciliation' }).click();
  await expect.poll(() => syncRequests).toEqual([{ mode: 'RECONCILIATION' }]);
});

test('queues full history verification separately from reconciliation', async ({ page }) => {
  const { syncRequests } = await openPageSettings(page, undefined, true);
  await page.getByRole('button', { name: 'Verify full history' }).click();
  await expect.poll(() => syncRequests).toEqual([{ mode: 'FULL_HISTORY_VERIFICATION' }]);
  await expect(page.getByText('Full history verification queued.', { exact: false })).toBeVisible();
});

test('shows a high-contrast Page connection failure in dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const { failure } = await openPageSettings(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Check connection' }).click();

  const alert = page.getByRole('alert').filter({ hasText: failure });
  await expect(alert).toBeVisible();
  const contrast = await alert.evaluate((element) => {
    const colors = getComputedStyle(element);
    const luminance = (color) => color.match(/\d+/g)
      .slice(0, 3)
      .map((value) => Number(value) / 255)
      .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
      .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0);
    return (luminance(colors.color) + 0.05) / (luminance(colors.backgroundColor) + 0.05);
  });
  expect(contrast).toBeGreaterThan(7);
});

test('asks for backfill confirmation only when a cutoff change moves earlier', async ({ page }) => {
  const { updates } = await openPageSettings(page, '2025-12-31T16:30:00.000Z');
  const date = page.getByLabel('Conversation start date');
  const confirmation = page.getByRole('checkbox', { name: /This moves the cutoff backward/ });

  await expect(date).toHaveValue('2026-01-01');
  await expect(confirmation).toHaveCount(0);
  await page.getByRole('button', { name: 'Save Page settings' }).click();
  await expect.poll(() => updates.length).toBe(1);
  await expect(page.getByText('Page settings saved', { exact: true })).toBeVisible();
  expect(updates[0]).not.toHaveProperty('conversationStartDate');
  expect(updates[0]).not.toHaveProperty('timeZone');
  expect(updates[0]).not.toHaveProperty('confirmBackfill');
  await expect(page.getByRole('button', { name: 'Save Page settings' })).toBeEnabled();

  await date.fill('2025-12-31');
  await expect(confirmation).toBeVisible();
  await date.fill('2026-01-02');
  await expect(confirmation).toHaveCount(0);
  await date.fill('2026-01-01');
  await expect(confirmation).toHaveCount(0);
  await page.getByLabel(/^Time zone/).fill('Asia/Tokyo');
  await expect(confirmation).toBeVisible();
});
