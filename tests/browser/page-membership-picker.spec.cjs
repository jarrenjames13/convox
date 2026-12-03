const { expect, test } = require('@playwright/test');

const AGENT_ID = '00000000-0000-4000-8000-000000000101';
const PAGE_ALPHA_ID = '00000000-0000-4000-8000-000000000111';
const PAGE_BETA_ID = '00000000-0000-4000-8000-000000000112';
const PAGE_GAMMA_ID = '00000000-0000-4000-8000-000000000113';

const agent = {
  id: AGENT_ID,
  username: 'membership-agent',
  email: 'membership-agent@example.test',
  firstName: 'Membership',
  lastName: 'Agent',
  fullName: 'Membership Agent',
  preferredName: null,
  role: 'AGENT',
  isActive: true,
  mustChangePassword: false,
};

const assignedPages = [
  { id: PAGE_ALPHA_ID, name: 'Page Alpha', unreadCount: 1 },
  { id: PAGE_BETA_ID, name: 'Page Beta', unreadCount: 2 },
  { id: PAGE_GAMMA_ID, name: 'Page Gamma', unreadCount: 3 },
];

function session() {
  return {
    accessToken: 'synthetic-membership-access-token',
    refreshToken: 'synthetic-membership-refresh-token',
    tokenType: 'Bearer',
    expiresIn: 900,
    user: agent,
  };
}

async function installApiMocks(page) {
  const state = {
    selectedPageIds: [],
    selectionWrites: [],
    conversationPageFilters: [],
  };

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    let status = 200;
    let payload = {};

    if (path.endsWith('/auth/login') || path.endsWith('/auth/refresh')) {
      payload = session();
    } else if (path.endsWith('/auth/me')) {
      payload = { user: agent };
    } else if (path.endsWith('/auth/logout')) {
      status = 204;
    } else if (path.endsWith('/agents/me/inbox-pages') && method === 'GET') {
      payload = {
        items: assignedPages,
        selectedPageIds: state.selectedPageIds,
      };
    } else if (path.endsWith('/agents/me/inbox-pages') && method === 'PUT') {
      const body = request.postDataJSON();
      state.selectedPageIds = body.selectedPageIds;
      state.selectionWrites.push([...state.selectedPageIds]);
      payload = {
        items: assignedPages,
        selectedPageIds: state.selectedPageIds,
      };
    } else if (path.endsWith('/conversations')) {
      state.conversationPageFilters.push(url.searchParams.getAll('pageIds'));
      payload = { items: [], total: 0, page: 1, limit: 50 };
    } else if (path.endsWith('/pages')) {
      payload = [];
    }

    await route.fulfill({
      status,
      contentType: 'application/json',
      body: status === 204 ? '' : JSON.stringify(payload),
    });
  });
  await page.route('**/socket.io/**', (route) => route.abort());
  return state;
}

async function signIn(page) {
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(agent.username);
  await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/\/inbox$/);
}

test('agent selects filtered Pages, multiple Pages, and all assigned Pages', async ({ page }) => {
  const api = await installApiMocks(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);

  let trigger = page.getByRole('button', { name: 'Filter Pages: All assigned Pages' });
  await trigger.click();
  const picker = page.getByRole('dialog');
  const alpha = picker.getByRole('checkbox', { name: 'Select Page Alpha; 1 unread conversations' });
  const beta = picker.getByRole('checkbox', { name: 'Select Page Beta; 2 unread conversations' });
  const gamma = picker.getByRole('checkbox', { name: 'Select Page Gamma; 3 unread conversations' });
  const search = picker.getByRole('searchbox', { name: 'Search assigned Pages' });
  const searchFrame = picker.locator('.agent-page-picker__search');
  const pageOptions = picker.getByRole('group', { name: 'Assigned Pages' });

  await expect(search).toBeFocused();
  await expect(search).toHaveCSS('border-top-width', '0px');
  await expect(search).toHaveCSS('outline-style', 'none');
  await expect(searchFrame).toHaveCSS('outline-style', 'solid');
  await expect(alpha).toHaveCSS('width', '16px');
  expect(await pageOptions.evaluate((list) => list.scrollWidth)).toBe(
    await pageOptions.evaluate((list) => list.clientWidth),
  );

  await alpha.uncheck();
  await gamma.uncheck();
  await search.fill('Gamma');
  await expect(gamma).toBeVisible();
  await picker.getByRole('button', { name: 'Select all Pages shown in this list' }).click();
  await expect(picker.getByText('2 Pages selected')).toBeVisible();
  await picker.getByRole('button', { name: 'Done', exact: true }).click();

  const multiplePages = [PAGE_BETA_ID, PAGE_GAMMA_ID];
  await expect.poll(() => api.selectionWrites.at(-1)).toEqual(multiplePages);
  await expect.poll(() => api.conversationPageFilters.at(-1)).toEqual(multiplePages);
  trigger = page.getByRole('button', { name: 'Filter Pages: 2 Pages selected' });
  await trigger.click();

  const allPicker = page.getByRole('dialog');
  await allPicker.getByRole('button', { name: 'Select all Pages shown in this list' }).click();
  await expect(allPicker.getByText('All assigned Pages selected')).toBeVisible();
  await allPicker.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => api.selectionWrites.at(-1)).toEqual([]);
  await expect.poll(() => api.conversationPageFilters.at(-1)).toEqual([]);

  trigger = page.getByRole('button', { name: 'Filter Pages: All assigned Pages' });
  await trigger.click();
  const clearPicker = page.getByRole('dialog');
  await clearPicker.getByRole('checkbox', { name: 'Select Page Alpha; 1 unread conversations' }).uncheck();
  await clearPicker.getByRole('button', { name: 'Clear selection' }).click();
  await expect(clearPicker.getByText('All assigned Pages selected')).toBeVisible();
  await clearPicker.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => api.selectionWrites.at(-1)).toEqual([]);
  await expect.poll(() => api.conversationPageFilters.at(-1)).toEqual([]);
});

test('mobile Page picker contains keyboard focus and restores it when closed', async ({ page }) => {
  await installApiMocks(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);

  const trigger = page.getByRole('button', { name: 'Filter Pages: All assigned Pages' });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  const search = dialog.getByRole('searchbox', { name: 'Search assigned Pages' });
  const close = dialog.getByRole('button', { name: 'Close Page picker' });
  const done = dialog.getByRole('button', { name: 'Done', exact: true });

  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(search).toBeFocused();

  await page.keyboard.press('Shift+Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(done).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');

  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
