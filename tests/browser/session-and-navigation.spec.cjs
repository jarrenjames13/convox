const { expect, test } = require('@playwright/test');

const syntheticSession = {
  accessToken: 'synthetic-browser-access-token',
  refreshToken: 'synthetic-browser-refresh-token',
  tokenType: 'Bearer',
  expiresIn: 900,
  user: {
    id: 'synthetic-super-admin-id',
    username: 'browser-admin',
    email: 'browser-admin@example.test',
    firstName: 'Browser',
    lastName: 'Admin',
    fullName: 'Browser Admin',
    preferredName: null,
    role: 'SUPER_ADMIN',
    isActive: true,
    mustChangePassword: false,
  },
};

async function mockApi(page, refreshTokens = [], options = {}) {
  let conversationRequests = 0;
  let failConversations = options.failConversations ?? false;
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let payload = {};
    let status = 200;

    if (path.endsWith('/auth/login')) {
      payload = syntheticSession;
    } else if (path.endsWith('/auth/refresh')) {
      refreshTokens.push(request.postDataJSON().refreshToken);
      payload = syntheticSession;
    } else if (path.endsWith('/auth/logout')) {
      status = 204;
    } else if (path.endsWith('/pages')) {
      payload = [];
    } else if (path.endsWith('/conversations')) {
      conversationRequests += 1;
      if (options.delayConversationsMs) {
        await new Promise((resolve) => setTimeout(resolve, options.delayConversationsMs));
      }
      if (failConversations) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'SYNTHETIC_FAILURE', message: 'Temporary test failure.', details: null },
          }),
        });
        return;
      }
      payload = { items: [], total: 0, page: 1, limit: 25 };
    }

    await route.fulfill({
      status,
      contentType: 'application/json',
      body: status === 204 ? '' : JSON.stringify(payload),
    });
  });
  return {
    get conversationRequests() {
      return conversationRequests;
    },
    clearConversationFailure() {
      failConversations = false;
    },
  };
}

test('signs in and restores its session from the session-scoped refresh token', async ({ page }) => {
  const refreshTokens = [];
  await mockApi(page, refreshTokens);
  await page.goto('/login');

  await page.getByLabel('Username or email').fill('browser-admin');
  await page.getByLabel('Password').fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(page).toHaveURL(/\/inbox$/);
  await expect(page.getByText('Authenticated session')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('convox.refresh-token')))
    .toBe('synthetic-browser-refresh-token');
  expect(await page.evaluate(() => localStorage.getItem('convox.refresh-token'))).toBeNull();

  await page.reload();
  await expect(page.getByText('Authenticated session')).toBeVisible();
  await expect.poll(() => refreshTokens.length).toBe(1);
  expect(refreshTokens).toEqual(['synthetic-browser-refresh-token']);
  await expect(page.getByText('No conversations are available yet.')).toBeVisible();
});

test('shows matching hover hints on both desktop sidebar controls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.getByText('Demo preview · no live data')).toBeVisible();

  const collapseButton = page.getByRole('button', { name: 'Collapse sidebar' });
  await collapseButton.hover();
  const collapseHint = collapseButton.locator('.sidebar-control-tooltip');
  await expect(collapseHint).toBeVisible();
  await expect(collapseHint).toContainText('Collapse sidebar');
  await expect(collapseHint.locator('kbd')).toHaveText('Ctrl+Shift+S');
  await collapseButton.click();

  const expandLogo = page.getByRole('link', {
    name: 'Convox home and expand sidebar',
  });
  await expandLogo.hover();
  const expandHint = expandLogo.locator('.sidebar-control-tooltip');
  await expect(expandHint).toBeVisible();
  await expect(expandHint).toContainText('Expand sidebar');
  await expect(expandHint.locator('kbd')).toHaveText('Ctrl+Shift+S');

  await page.keyboard.press('Control+Shift+S');
  await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();

  await page.emulateMedia({ colorScheme: 'light' });
  const themeButton = page.getByRole('button', { name: 'Toggle color theme' });
  await expect(themeButton).toHaveAttribute('aria-pressed', 'false');
  await themeButton.click();
  await expect(themeButton).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('opens the mobile drawer and returns focus after Escape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  const menuButton = page.locator('.mobile-menu-button');
  await menuButton.click();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('dialog', { name: 'Primary navigation' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  await expect(menuButton).toBeFocused();
});

test('shows loading, empty, and retryable inbox error states', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const api = await mockApi(page, [], { delayConversationsMs: 300 });
  await page.goto('/login');
  await page.getByLabel('Username or email').fill('browser-admin');
  await page.getByLabel('Password').fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(
    page.locator('.inbox-list-scroll').getByText('Loading conversations…'),
  ).toBeVisible();
  await expect(page.getByText('No conversations are available yet.')).toBeVisible();
  expect(api.conversationRequests).toBe(1);
});

test('recovers from a failed inbox request through its retry action', async ({ page }) => {
  const api = await mockApi(page, [], { failConversations: true });
  await page.goto('/login');
  await page.getByLabel('Username or email').fill('browser-admin');
  await page.getByLabel('Password').fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(page.getByText('Conversations could not be loaded.')).toBeVisible();
  api.clearConversationFailure();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('No conversations are available yet.')).toBeVisible();
  expect(api.conversationRequests).toBeGreaterThan(1);
});
