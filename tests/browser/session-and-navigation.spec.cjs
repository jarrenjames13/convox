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
const renewedSession = {
  ...syntheticSession,
  accessToken: 'renewed-browser-access-token',
  refreshToken: 'rotated-browser-refresh-token',
};

async function mockApi(page, refreshTokens = [], options = {}) {
  let conversationRequests = 0;
  let failConversations = options.failConversations ?? false;
  const expiredRequests = [];
  const renewedRequests = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let payload = {};
    let status = 200;

    if (options.expireAccess && /\/(pages|conversations)$/.test(path)) {
      const authorization = request.headers().authorization;
      if (authorization === `Bearer ${syntheticSession.accessToken}`) {
        expiredRequests.push(path);
        await route.fulfill({ status: 401, json: { error: { message: 'Unauthorized' } } });
        return;
      }
      if (authorization === `Bearer ${renewedSession.accessToken}`) renewedRequests.push(path);
    }

    if (path.endsWith('/auth/login')) {
      payload = options.session ?? syntheticSession;
    } else if (path.endsWith('/auth/refresh')) {
      refreshTokens.push(request.postDataJSON().refreshToken);
      payload = options.rotateToken ? renewedSession : (options.session ?? syntheticSession);
    } else if (path.endsWith('/auth/logout')) {
      status = 204;
    } else if (path.endsWith('/agents/me/inbox-pages')) {
      payload = { items: [], selectedPageIds: [] };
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
    expiredRequests,
    renewedRequests,
    get conversationRequests() {
      return conversationRequests;
    },
    clearConversationFailure() {
      failConversations = false;
    },
  };
}

test('shows or hides the login password and honors the server lockout countdown', async ({ page }) => {
  await page.clock.install();
  let attempts = 0;
  await page.route('**/api/v1/auth/login', async (route) => {
    attempts += 1;
    await route.fulfill({
      status: 429, json: { error: { code: 'LOGIN_LOCKED', message: 'Locked', details: { retryAfterSeconds: 300 } } },
    });
  });

  await page.goto('/login');
  await page.getByLabel('Username or email').fill('sample-agent');
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('Synthetic-Pass-42!');
  await expect(password).toHaveAttribute('type', 'password');
  const toggle = page.getByRole('button', { name: 'Show password' });
  const restingBounds = await toggle.boundingBox();
  await toggle.hover();
  await expect(toggle).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  await page.mouse.down();
  expect(await toggle.boundingBox()).toEqual(restingBounds);
  await page.mouse.up();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue('Synthetic-Pass-42!');
  await page.getByRole('button', { name: 'Hide password' }).click();
  await expect(password).toHaveAttribute('type', 'password');
  expect(attempts).toBe(0);

  const submit = page.getByRole('button', { name: 'Continue', exact: true });
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText('Too many sign-in attempts.');
  await expect(submit).toBeDisabled();
  await page.clock.fastForward(300_000);
  await expect(submit).toBeEnabled();
  expect(attempts).toBe(1);
});

test('an agent can enable and disable routing availability from the top bar', async ({ page }) => {
  const session = { ...syntheticSession, user: { ...syntheticSession.user, role: 'AGENT' } };
  await mockApi(page, [], { session });
  let availability = { presenceStatus: 'OFFLINE', acceptingConversations: false };
  const updates = [];
  await page.route('**/api/v1/agents/me/presence', async (route) => {
    if (route.request().method() === 'PATCH') {
      availability = route.request().postDataJSON();
      updates.push(availability);
    }
    await route.fulfill({ json: availability });
  });

  await page.goto('/login');
  await page.getByLabel('Username or email').fill('browser-admin');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  const profile = page.locator('.sidebar-profile');
  const closedProfile = await profile.boundingBox();
  await page.getByRole('button', { name: 'Open account menu for Browser Admin' }).click();
  await expect.poll(() => profile.boundingBox()).toEqual(closedProfile);
  const menu = await page.getByRole('region', { name: 'Account and Facebook linking' }).boundingBox();
  expect(menu.y + menu.height).toBeLessThan(closedProfile.y);
  const footer = page.locator('.sidebar-footer');
  const footerBounds = await footer.boundingBox();
  expect(Math.round(footerBounds.y + footerBounds.height)).toBe(page.viewportSize().height);
  await expect(page.getByRole('region', { name: 'Account and Facebook linking' }).getByRole('switch')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const control = page.locator('.topbar').getByRole('switch', { name: 'Available for conversations' });
  await expect(control).toHaveText('Unavailable');
  await control.click();
  await expect(control).toBeChecked();
  await page.reload();
  await expect(control).toBeChecked();
  await control.click();
  await expect(control).not.toBeChecked();
  expect(updates).toEqual([
    { presenceStatus: 'ONLINE', acceptingConversations: true },
    { presenceStatus: 'OFFLINE', acceptingConversations: false },
  ]);
});

test('edits a profile and changes a password from Account & Linking', async ({ page }) => {
  await mockApi(page);
  let identity = syntheticSession.user;
  const writes = [];
  await page.route('**/api/v1/auth/me', async (route) => {
    const fields = route.request().postDataJSON();
    writes.push(fields);
    identity = { ...identity, firstName: fields.firstName, preferredName: fields.preferredName,
      fullName: `${fields.firstName} ${fields.lastName}`, email: fields.email };
    await route.fulfill({ json: { user: identity } });
  });
  await page.route('**/api/v1/auth/me/password', async (route) => {
    writes.push(route.request().postDataJSON());
    await route.fulfill({ json: { ...renewedSession, user: identity } });
  });

  await page.goto('/login');
  await page.getByLabel('Username or email').fill('browser-admin');
  await page.getByLabel('Password', { exact: true }).fill('Synthetic-Current-42!');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.goto('/settings/account');
  await expect(page.getByRole('heading', { name: 'Account & Linking' })).toBeVisible();
  await expect(page.locator('main').getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  await expect(page.locator('main').getByRole('textbox')).toHaveCount(0);
  const editProfile = page.getByRole('button', { name: 'Edit profile' });
  await editProfile.click();
  const profile = page.getByRole('dialog', { name: 'Edit profile' });
  await expect(profile.getByLabel('First name')).toBeFocused();
  await profile.getByLabel('First name').fill('Unsaved');
  await page.keyboard.press('Escape');
  await expect(profile).toHaveCount(0);
  await expect(editProfile).toBeFocused();
  expect(writes).toHaveLength(0);
  await editProfile.click();
  await expect(profile.getByLabel('First name')).toHaveValue('Browser');
  await profile.getByLabel('First name').fill('Updated');
  await page.getByLabel('Preferred name (optional)').fill('Test');
  await page.getByLabel('Email', { exact: true }).fill('updated@example.test');
  await page.getByLabel('Current password for email change').fill('Synthetic-Current-42!');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('heading', { name: 'Updated Admin' })).toBeVisible();
  await expect(page.getByText('Profile saved.')).toBeVisible();

  await expect(profile).toHaveCount(0);
  await page.getByRole('button', { name: 'Change password' }).click();
  const password = page.getByRole('dialog', { name: 'Change password' });
  await password.getByLabel('Current password', { exact: true }).fill('Synthetic-Current-42!');
  await password.getByLabel('New password', { exact: true }).fill('Synthetic-New-42!');
  await password.getByLabel('Confirm new password').fill('Synthetic-Wrong-42!');
  await password.getByRole('button', { name: 'Change password' }).click();
  await expect(password.getByRole('alert')).toHaveText('New password confirmation does not match.');
  expect(writes).toHaveLength(1);
  await password.getByLabel('Confirm new password').fill('Synthetic-New-42!');
  await password.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed.')).toBeVisible();
  await expect(password).toHaveCount(0);
  const passwordButton = page.getByRole('button', { name: 'Change password' });
  await expect(passwordButton).toBeFocused();
  await passwordButton.click();
  await expect(password.getByLabel('Current password', { exact: true })).toHaveValue('');
  await password.getByRole('button', { name: 'Cancel' }).click();
  expect(writes.at(-1)).toEqual({
    currentPassword: 'Synthetic-Current-42!',
    newPassword: 'Synthetic-New-42!',
    confirmPassword: 'Synthetic-New-42!',
  });
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('convox.refresh-token'))).toBe(renewedSession.refreshToken);
});

test('signs in and restores its session from the session-scoped refresh token', async ({ page }) => {
  const refreshTokens = [];
  await mockApi(page, refreshTokens);
  await page.goto('/login');

  await page.getByLabel('Username or email').fill('browser-admin');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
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

test('refreshes once and retries concurrent Inbox requests after an access token expires', async ({ page }) => {
  const refreshTokens = [];
  const api = await mockApi(page, refreshTokens, { expireAccess: true, rotateToken: true });
  await page.goto('/login');
  await page.getByLabel('Username or email').fill('browser-admin');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(page.getByText('No conversations are available yet.')).toBeVisible();
  await expect.poll(() => api.renewedRequests.length).toBe(2);
  expect(api.expiredRequests.sort()).toEqual(['/api/v1/conversations', '/api/v1/pages']);
  expect(api.renewedRequests.sort()).toEqual(['/api/v1/conversations', '/api/v1/pages']);
  expect(refreshTokens).toEqual([syntheticSession.refreshToken]);
  expect(await page.evaluate(() => sessionStorage.getItem('convox.refresh-token')))
    .toBe(renewedSession.refreshToken);
  await expect(page).toHaveURL(/\/inbox$/);
});

test('renews an idle signed-in session before the access token expires', async ({ page }) => {
  const refreshTokens = [];
  await page.clock.install();
  await mockApi(page, refreshTokens, { rotateToken: true });
  await page.goto('/login');
  await page.getByLabel('Username or email').fill('browser-admin');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('No conversations are available yet.')).toBeVisible();

  await page.clock.fastForward(870_000);
  await expect.poll(() => refreshTokens.length).toBe(1);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('convox.refresh-token')))
    .toBe(renewedSession.refreshToken);
  await expect(page).toHaveURL(/\/inbox$/);
});

test('previews each role’s workspace with sample data and no API or realtime traffic', async ({ page }) => {
  const requests = [];
  await page.route(/\/api\/|\/socket\.io\//, async (route) => {
    requests.push(route.request().url());
    await route.abort();
  });
  page.on('websocket', (socket) => {
    if (new URL(socket.url()).pathname.startsWith('/socket.io')) requests.push(socket.url());
  });

  await page.goto('/preview');
  await expect(page.getByRole('link', { name: 'Convox home', exact: true })).toHaveAttribute('href', '/');
  const nav = page.getByRole('navigation', { name: 'Workspace destinations' });
  const supervisorDestinations = ['Dashboard', 'Page Telemetry', 'Agent Handoffs', 'Audit log', 'User management', 'Team & Routing', 'Quick replies'];
  const rolePicker = page.getByRole('combobox', { name: 'Preview the app as a role' });
  const open = async (title) => {
    await nav.getByRole('link', { name: title, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
  };

  await page.getByRole('button', { name: /Sample contact 01/ }).click();
  await expect(page.getByLabel('Reply message')).toBeVisible();
  await expect(page.getByText('Could you share the enrollment schedule?', { exact: true }).last()).toBeVisible();
  const draft = page.getByLabel('Reply message');
  await draft.fill('Temporary preview reply');
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeDisabled();
  await draft.press('Enter');
  await expect(page.getByText('Replies are disabled in preview. Text typed here is temporary.')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Temporary preview reply');
  await page.reload();
  await expect(draft).toHaveValue('');

  await open('Facebook Pages');
  await expect(page.getByText('Admissions Page', { exact: true }).first()).toBeVisible();
  for (const title of supervisorDestinations) {
    await open(title);
    await expect(page.locator('main .form-error')).toHaveCount(0);
  }
  await open('Mobile app');
  await expect(page.getByRole('heading', { name: 'Release management' })).toBeVisible();

  await rolePicker.click();
  await page.getByRole('option', { name: 'Admin', exact: true }).click();
  await expect(nav.getByRole('link', { name: 'Facebook Pages', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Release management' })).toHaveCount(0);
  for (const title of supervisorDestinations) await open(title);

  await rolePicker.click();
  await page.getByRole('option', { name: 'Agent', exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/quick-replies$/);
  await expect(nav.getByRole('link')).toHaveCount(3);
  await expect(page.getByRole('heading', { level: 1, name: 'Quick replies', exact: true })).toBeVisible();
  const availability = page.getByRole('switch', { name: 'Available for conversations' });
  await expect(availability).toHaveText('Available');
  await expect(availability).toBeDisabled();
  await open('Mobile app');
  await page.reload();
  await expect(rolePicker).toHaveText('Agent');
  await page.getByRole('button', { name: 'Open account menu for Taylor Kim' }).click();
  await page.getByRole('link', { name: 'Account & Linking settings' }).click();
  await expect(page.getByRole('heading', { name: 'Account & Linking', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit profile' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Change password' })).toBeDisabled();
  await page.getByRole('button', { name: 'Link Facebook account', exact: true }).click();
  await expect(page.getByText('Facebook linking is unavailable in the sample workspace.')).toBeVisible();
  expect(page.context().pages()).toHaveLength(1);
  await page.getByRole('button', { name: 'Open account menu for Taylor Kim' }).click();
  const accountMenu = page.getByRole('region', { name: 'Account and Facebook linking' });
  await expect(accountMenu.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  await accountMenu.getByRole('link', { name: 'Exit preview' }).click();
  await expect(page.getByRole('heading', { name: 'One inbox for every Page.' })).toBeVisible();
  expect(requests).toEqual([]);
});

test('inserts Facebook picker emoji at the caret without calling the API or a CDN', async ({ page }) => {
  const external = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/') || !['localhost', '127.0.0.1'].includes(url.hostname)) external.push(url.href);
  });
  await page.goto('/preview');
  await page.getByRole('button', { name: /Sample contact 01/ }).click();
  const draft = page.getByLabel('Reply message');
  await draft.fill('Hi there');
  await draft.evaluate((input) => input.setSelectionRange(3, 8));
  const choose = page.getByRole('button', { name: 'Choose emoji' });
  await choose.click();
  const picker = page.getByRole('dialog', { name: 'Emoji picker' });
  await picker.getByPlaceholder('Search').fill('thumbs up');
  const thumbsUp = picker.getByRole('button', { name: '👍', exact: true });
  await expect(thumbsUp).toBeVisible();
  await expect(thumbsUp.locator('[data-emoji-set="facebook"] span')).toHaveCSS('background-image', /facebook-15\.png/);
  await thumbsUp.click();
  await expect(draft).toHaveValue('Hi 👍');
  await expect(draft).toBeFocused();
  await expect(picker).toHaveCount(0);
  await choose.click();
  await expect(picker).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(choose).toBeFocused();
  expect(external).toEqual([]);
});

test('returns home from sign-in and keeps the homepage theme across navigation', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Toggle color theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('link', { name: 'Convox home' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('shows the homepage and opens the Inbox preview only after opting in', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/inbox');
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'One inbox for every Page.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('link', { name: 'Explore the preview' }).click();
  await expect(page.getByRole('region', { name: 'Preview mode' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Preview mode' })).toBeVisible();
  const banner = page.getByRole('region', { name: 'Preview mode' });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const header = await page.locator('.topbar').boundingBox();
    const notice = await banner.boundingBox();
    const refresh = page.getByRole('button', { name: 'Refresh inbox' });
    await expect(page.getByRole('heading', { name: 'Conversations', exact: true })).toBeInViewport();
    await expect(refresh).toBeInViewport();
    expect(header.y).toBeCloseTo(notice.y + notice.height, 0);
    expect((await refresh.boundingBox()).y).toBeGreaterThanOrEqual(header.y + header.height);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(844);
  }

  await expect(banner.getByText('Sample data', { exact: true })).toBeVisible();
  await expect(banner.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await banner.getByRole('link', { name: 'Exit preview' }).click();
  await expect(page.getByRole('heading', { name: 'One inbox for every Page.' })).toBeVisible();
});

test('shows matching hover hints on both desktop sidebar controls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/preview');
  await expect(page.getByRole('region', { name: 'Preview mode' })).toBeVisible();

  const collapseButton = page.getByRole('button', { name: 'Collapse sidebar' });
  await collapseButton.hover();
  const collapseHint = collapseButton.locator('.sidebar-control-tooltip');
  await expect(collapseHint).toBeVisible();
  await expect(collapseHint).toContainText('Collapse sidebar');
  await expect(collapseHint.locator('kbd')).toHaveText('Ctrl+Shift+S');
  await collapseButton.click();

  const expandButton = page.getByRole('link', { name: 'Expand sidebar', exact: true });
  await expandButton.hover();
  const expandHint = expandButton.locator('.sidebar-control-tooltip');
  await expect(expandHint).toBeVisible();
  await expect(expandHint).toContainText('Expand sidebar');
  await expect(expandHint.locator('kbd')).toHaveText('Ctrl+Shift+S');

  const workspaceUrl = page.url();
  await expandButton.click();
  await expect(page).toHaveURL(workspaceUrl);
  await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Convox home', exact: true })).toHaveAttribute('href', '/');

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
  await page.goto('/preview');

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
  await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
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
  await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(page.getByText('Conversations could not be loaded.')).toBeVisible();
  api.clearConversationFailure();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('No conversations are available yet.')).toBeVisible();
  expect(api.conversationRequests).toBeGreaterThan(1);
});

for (const { width, height } of [
  { width: 360, height: 800 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
]) {
  test(`fits each role workspace at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/preview');
    const compact = width <= 1024;
    const menu = page.getByRole('button', { name: 'Open navigation menu' });
    const nav = page.getByRole('navigation', { name: 'Workspace destinations' });
    const picker = page.getByRole('combobox', { name: 'Preview the app as a role' });
    const checkWidth = async () => {
      await expect.poll(() => page.evaluate(() => {
        const main = document.querySelector('main');
        if (document.documentElement.scrollWidth <= innerWidth && main.scrollWidth <= main.clientWidth) return [];
        return [location.pathname, ...Array.from(main.querySelectorAll('*'))
          .filter((element) => !element.closest('.scroll-area__viewport') && element.getBoundingClientRect().right > innerWidth + 1)
          .slice(0, 12).map((element) => String(element.className))];
      })).toEqual([]);
    };
    const open = async (name) => {
      if (compact) await menu.click();
      await nav.getByRole('link', { name, exact: true }).click();
      await checkWidth();
    };
    const common = ['My Inbox', 'Quick replies', 'Mobile app'];
    const supervisor = ['Dashboard', 'Page Telemetry', 'Agent Handoffs', 'Audit log', 'User management', 'Team & Routing'];
    for (const [role, destinations] of [
      ['Super Admin', [...common, ...supervisor, 'Facebook Pages']],
      ['Admin', [...common, ...supervisor]],
      ['Agent', common],
    ]) {
      await picker.click();
      await page.getByRole('option', { name: role, exact: true }).click();
      await open('My Inbox');
      await expect(page.locator('.inbox-list-pane')).toBeVisible();
      if (compact) await expect(page.locator('.inbox-thread-pane')).toBeHidden();
      await page.getByRole('button', { name: /Sample contact 01/ }).click();
      await expect(page.getByLabel('Reply message')).toBeVisible();
      await checkWidth();
      if (compact) {
        await expect(page.locator('.inbox-list-pane')).toBeHidden();
        await page.getByRole('button', { name: 'Back to conversations' }).click();
        await expect(page.locator('.inbox-list-pane')).toBeVisible();
      }
      for (const name of destinations.slice(1)) await open(name);
    }
  });
}

test('uses the configured API origin for Socket.IO', async ({ page, baseURL }) => {
  await page.goto('/login');
  const socket = await page.evaluate(async () => {
    const { createRealtimeClient } = await import('/src/lib/realtime.ts');
    const client = createRealtimeClient(() => undefined);
    return { origin: client.io.uri, namespace: client.nsp, path: client.io.opts.path };
  });
  const expectedOrigin = new URL(process.env.VITE_API_BASE_URL || '/api/v1', baseURL).origin;
  expect(new URL(socket.origin).origin).toBe(expectedOrigin);
  expect(socket.namespace).toBe('/realtime');
  expect(socket.path).toBe('/socket.io');
});
