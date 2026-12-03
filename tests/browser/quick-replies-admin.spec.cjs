const { expect, test } = require('@playwright/test');

const ADMIN_ID = '00000000-0000-4000-8000-000000000201';
const REPLY_ID = '00000000-0000-4000-8000-000000000203';
const CREATED_AT = '2026-12-01T08:00:00.000Z';

const admin = {
  id: ADMIN_ID,
  username: 'quick-reply-admin',
  email: 'quick-reply-admin@example.test',
  firstName: 'Quick',
  lastName: 'Admin',
  fullName: 'Quick Admin',
  preferredName: null,
  role: 'ADMIN',
  isActive: true,
  mustChangePassword: false,
};

for (const role of ['ADMIN', 'SUPER_ADMIN', 'AGENT']) {
  test(`${role} manages a shared quick reply library`, async ({ page, context }) => {
    const user = { ...admin, role };
    const calls = [];
    let replies = [];
    await context.route('**/api/v1/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.replace(/^\/api\/v1/, '');
      const method = request.method();
      let status = 200;
      let body = {};

      if (method === 'POST' && path === '/auth/login') {
        body = {
          accessToken: 'synthetic-quick-reply-admin-access',
          refreshToken: 'synthetic-quick-reply-admin-refresh',
          tokenType: 'Bearer',
          expiresIn: 900,
          user,
        };
      } else if (method === 'POST' && path === '/auth/refresh') {
        body = {
          accessToken: 'synthetic-quick-reply-admin-access',
          refreshToken: 'synthetic-quick-reply-admin-refresh',
          tokenType: 'Bearer',
          expiresIn: 900,
          user,
        };
      } else if (method === 'POST' && path === '/auth/logout') {
        status = 204;
      } else {
        const authorization = request.headers().authorization || '';
        if (authorization !== 'Bearer synthetic-quick-reply-admin-access') {
          status = 401;
          body = { error: { code: 'AUTH_REQUIRED', message: 'Sign in is required.', details: null } };
        } else if (method === 'GET' && path === '/pages') {
          body = [];
        } else if (method === 'GET' && path === '/quick-replies') {
          calls.push({ method, path });
          body = { items: replies };
        } else if (method === 'POST' && path === '/quick-replies') {
          calls.push({ method, path, body: request.postDataJSON() });
          replies = [{
            id: REPLY_ID,
            pageId: null,
            ...request.postDataJSON(),
            isEnabled: true,
            createdAt: CREATED_AT,
            updatedAt: CREATED_AT,
          }];
          status = 201;
          body = replies[0];
        } else if (method === 'PATCH' && path === `/quick-replies/${REPLY_ID}`) {
          replies = [{ ...replies[0], ...request.postDataJSON() }];
          body = replies[0];
        } else if (method === 'DELETE' && path === `/quick-replies/${REPLY_ID}`) {
          replies = [{ ...replies[0], isEnabled: false }];
          body = replies[0];
        } else if (method === 'GET' && path === '/agents/me/inbox-pages') {
          body = { items: [], selectedPageIds: [] };
        } else if (method === 'GET' && path === '/conversations') {
          body = { items: [], total: 0, page: 1, limit: 25 };
        } else {
          calls.push({ method, path });
        }
      }

      await route.fulfill({
        status,
        contentType: 'application/json',
        body: status === 204 ? '' : JSON.stringify(body),
      });
    });

    await page.goto('/login');
    await page.getByLabel('Username or email').fill(admin.username);
    await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page).toHaveURL(/\/inbox$/);
    await expect(page.getByRole('link', { name: 'Quick replies' })).toBeVisible();

    await page.getByRole('link', { name: 'Quick replies' }).click();
    await expect(
      page.getByRole('heading', { name: 'Quick replies', level: 1 }),
    ).toBeVisible();
    await expect(page.getByText('All active Pages', { exact: true })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Facebook Page' })).toHaveCount(0);
    await page.getByLabel('Title', { exact: true }).fill('Greeting');
    await page.getByLabel('Reply text', { exact: true }).fill('Thanks for contacting us.');
    await page.getByRole('button', { name: 'Add quick reply' }).click();

    await expect(page.getByText('Quick reply saved.')).toBeVisible();
    expect(calls).toContainEqual({
      method: 'POST',
      path: '/quick-replies',
      body: { title: 'Greeting', content: 'Thanks for contacting us.' },
    });
    expect(replies).toHaveLength(1);

    await page.getByRole('button', { name: 'Edit Greeting' }).click();
    await page.getByLabel('Reply text', { exact: true }).fill('Happy to help.');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Happy to help.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Disable Greeting' }).click();
    await expect(page.getByRole('button', { name: 'Enable Greeting' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Reply status' }).click();
    await page.getByRole('option', { name: 'Enabled', exact: true }).click();
    await expect(page.getByText('No replies match your filters.')).toBeVisible();
  });
}
