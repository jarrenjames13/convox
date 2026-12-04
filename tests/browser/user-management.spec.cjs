const { expect, test } = require('@playwright/test');

function account(role, username) {
  return {
    id: username,
    username,
    firstName: 'Test',
    lastName: username,
    fullName: `Test ${username}`,
    email: null,
    role,
    isActive: true,
    mustChangePassword: false,
  };
}

for (const role of ['SUPER_ADMIN', 'ADMIN']) {
  test(`${role} sees its managed accounts and can update the allowed role`, async ({ page }) => {
    const current = account(role, 'operator');
    const agent = account('AGENT', 'campus-agent');
    const admin = { ...account('ADMIN', 'campus-admin'), lastLoginAt: '2026-12-04T01:00:00Z', lastActivityAt: '2026-12-04T02:00:00Z' };
    let adminListRequests = 0;
    let adminDeleted = false;
    const writes = [];
    let workloadLimit = 10;
    let pageLimit = null;
    const assignedPage = { id: 'sample-page', metaPageId: '123', name: 'Campus Support', isActive: true };
    await page.route('**/api/v1/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === '/api/v1/auth/login') {
        return route.fulfill({
          json: { accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh', expiresIn: 900, user: current },
        });
      }
      if (path === '/api/v1/agents') {
        return route.fulfill({ json: [{ user: agent, userId: agent.id, maxActiveConversations: workloadLimit }] });
      }
      if (path === '/api/v1/pages') {
        return route.fulfill({ json: [assignedPage] });
      }
      if (path === '/api/v1/pages/sample-page/agents') {
        if (request.method() === 'POST') {
          const data = request.postDataJSON();
          writes.push({ path, data });
          pageLimit = data.maxActiveConversations;
          return route.fulfill({ json: { isEnabled: true } });
        }
        return route.fulfill({ json: [{ agentId: agent.id, pageId: assignedPage.id,
          isEnabled: true, maxActiveConversations: pageLimit }] });
      }
      if (path === '/api/v1/users/admins') {
        if (request.method() === 'POST') return route.fulfill({ json: { credentials: { username: 'new-admin', temporaryPassword: 'synthetic-temp-password', signInUrl: 'https://convox.example.test/login' } } });
        adminListRequests += 1;
        return route.fulfill({ json: adminDeleted ? [] : [admin] });
      }
      if (path === '/api/v1/users/managed/username-availability') {
        return route.fulfill({ json: { available: request.postDataJSON().username !== 'campus-admin' } });
      }
      if (path === '/api/v1/users/managed/campus-agent/removal-impact') {
        return route.fulfill({ json: { openConversations: 3 } });
      }
      if (path === '/api/v1/users/managed/campus-admin/temporary-credentials') {
        return route.fulfill({ json: { username: admin.username, temporaryPassword: 'synthetic-regenerated-password', signInUrl: 'https://convox.example.test/login' } });
      }
      if (path === '/api/v1/users/managed/campus-admin' && request.method() === 'DELETE') {
        adminDeleted = true;
        return route.fulfill({ status: 204 });
      }
      if (request.method() === 'PATCH') {
        writes.push({ path, data: request.postDataJSON() });
        if (request.postDataJSON().maxActiveConversations) workloadLimit = request.postDataJSON().maxActiveConversations;
        if (path.endsWith('/status')) agent.isActive = false;
        if (path.endsWith('/campus-admin')) Object.assign(admin, request.postDataJSON());
        return route.fulfill({ json: {} });
      }
      return route.fulfill({ json: { items: [], total: 0 } });
    });

    await page.goto('/login');
    await page.getByLabel('Username or email').fill('operator');
    await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('link', { name: 'User management' }).click();
    await expect(page.getByRole('heading', { name: 'User management' })).toBeVisible();
    const adminButton = page.getByRole('button', { name: 'Manage campus-admin' });
    if (role === 'SUPER_ADMIN') {
      await expect(adminButton).toBeVisible();
      const search = page.getByRole('searchbox', { name: 'Search accounts' });
      await page.getByRole('button', { name: 'Disabled 0', exact: true }).click();
      await expect(page.getByText('No accounts match your search and filters.')).toBeVisible();
      await expect(page.getByText('Showing 0 of 2 accounts')).toBeVisible();
      await page.getByRole('button', { name: 'All 2', exact: true }).click();
      await search.fill('nonexistent-account');
      await expect(page.getByText('No accounts match your search and filters.')).toBeVisible();
      await search.fill('campus-agent');
      await expect(adminButton).toHaveCount(0);
      await search.clear();
      await page.getByRole('button', { name: 'Admins 1', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Manage campus-agent' })).toHaveCount(0);
      await page.getByRole('button', { name: 'All 2', exact: true }).click();
      await page.getByRole('button', { name: 'Add account' }).click();
      const createAdmin = page.getByRole('dialog', { name: 'Add account' });
      await createAdmin.getByRole('radio', { name: 'Admin', exact: true }).check();
      const username = createAdmin.getByRole('textbox', { name: 'Username' });
      const submitAccount = createAdmin.getByRole('button', { name: 'Create account' });
      await username.fill('a');
      await expect(createAdmin.getByText('Enter at least 2 characters.')).toBeVisible();
      await expect(submitAccount).toBeDisabled();
      await username.fill('campus-admin');
      await expect(createAdmin.getByText('This username is already in use.')).toBeVisible();
      await expect(submitAccount).toBeDisabled();
      await page.mouse.click(2, 2);
      await expect(createAdmin.getByText('Close and discard the username you entered?')).toBeVisible();
      await createAdmin.getByRole('button', { name: 'Keep open' }).click();
      await username.fill('new-admin');
      await expect(createAdmin.getByText('Username available')).toBeVisible();
      const originalDialog = await createAdmin.elementHandle();
      await submitAccount.click();
      const dialog = page.getByRole('dialog', { name: 'Save these sign-in details' });
      await expect(dialog.getByText('synthetic-temp-password')).toBeVisible();
      await expect(dialog.getByText('https://convox.example.test/login')).toBeVisible();
      expect(await originalDialog.evaluate((element) => element.isConnected && element.matches(':modal'))).toBe(true);
      await dialog.getByRole('button', { name: 'Done' }).click();
      await expect(dialog.getByText(/You haven’t copied these credentials/)).toBeVisible();
      await dialog.getByRole('button', { name: 'Keep open' }).click();
      await page.evaluate(() => {
        Object.defineProperty(navigator.clipboard, 'writeText', {
          value: async (text) => { window.copiedLoginDetails = text; },
        });
      });
      await dialog.getByRole('button', { name: 'Copy login details' }).click();
      await expect(dialog.getByRole('button', { name: 'Copied' })).toBeVisible();
      expect(await page.evaluate(() => window.copiedLoginDetails))
        .toBe(`Username: new-admin
Temporary password: synthetic-temp-password
Sign in: https://convox.example.test/login`);
      await dialog.getByRole('button', { name: 'Done' }).click();
      await expect(dialog).toHaveCount(0);
      await adminButton.click();
      await expect(page.getByRole('button', { name: 'Save name' })).toBeDisabled();
      await page.getByLabel('Last name').fill('Updated');
      await page.getByRole('button', { name: 'Save name' }).click();
      await expect(page.getByText('Name saved.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Saved ✓' })).toBeDisabled();
      expect(writes).toEqual([{ path: '/api/v1/users/admins/campus-admin', data: { firstName: 'Test', lastName: 'Updated' } }]);
      await expect(page.getByRole('button', { name: 'Save workload limit' })).toHaveCount(0);
      await expect(page.locator('time[datetime="2026-12-04T01:00:00Z"]')).toHaveCount(0);
      await expect(page.locator('time[datetime="2026-12-04T02:00:00Z"]')).toBeVisible();
      await page.getByRole('button', { name: 'Reset password' }).click();
      await page.getByRole('button', { name: 'Confirm reset' }).click();
      await expect(dialog.getByText('synthetic-regenerated-password')).toBeVisible();
      await dialog.getByRole('button', { name: 'Copy login details' }).click();
      expect(await page.evaluate(() => window.copiedLoginDetails)).toContain('Sign in: https://convox.example.test/login');
      await dialog.getByRole('button', { name: 'Done' }).click();
      await page.getByRole('button', { name: 'Delete account' }).click();
      expect(adminDeleted).toBe(false);
      await expect(page.getByRole('button', { name: 'Confirm delete' })).toBeDisabled();
      await expect(page.getByRole('alertdialog', { name: 'Delete account' })).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'Confirm username' })).toBeFocused();
      await page.getByRole('textbox', { name: 'Confirm username' }).fill('  CAMPUS-ADMIN  ');
      await page.getByRole('button', { name: 'Confirm delete' }).click();
      await expect(adminButton).toHaveCount(0);

    } else {
      await page.getByRole('button', { name: 'Add account' }).click();
      await expect(page.getByRole('radio', { name: 'Admin', exact: true })).toHaveCount(0);
      await page.getByRole('dialog', { name: 'Add account' }).getByRole('button', { name: 'Cancel' }).click();
      await page.getByRole('button', { name: 'Manage campus-agent' }).click();
      await expect(adminButton).toHaveCount(0);
      expect(adminListRequests).toBe(0);
      await page.getByRole('button', { name: 'Disable account' }).click();
      expect(writes).toEqual([]);
      await expect(page.getByText('3 open conversations will be released for reassignment.')).toBeVisible();
      await page.getByRole('button', { name: 'Confirm disable' }).click();
      await expect(page.getByText('Account disabled.')).toBeVisible();
      expect(writes).toEqual([{ path: '/api/v1/agents/campus-agent/status', data: { isActive: false } }]);
    }
    await page.getByRole('link', { name: 'Team & Routing' }).click();
    await expect(page.getByRole('heading', { name: 'Agent Page assignments' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create agent' })).toHaveCount(0);
    if (role === 'SUPER_ADMIN') {
      const limit = page.getByRole('spinbutton', { name: 'Active conversation limit across Pages' });
      await expect(limit).toHaveValue('10');
      await expect(page.getByRole('button', { name: 'Save workload limit' })).toBeDisabled();
      await limit.fill('501');
      await expect(page.getByText('Enter a whole number from 1 to 500.')).toBeVisible();
      await limit.fill('12');
      await page.getByRole('button', { name: 'Save workload limit' }).click();
      await expect(page.getByText('Workload limit saved: 12 active conversations')).toBeVisible();
      expect(writes.at(-1)).toEqual({ path: '/api/v1/agents/campus-agent', data: { maxActiveConversations: 12 } });
      await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled();
      const pageLimitInput = page.getByRole('spinbutton', { name: 'Page limit for Campus Support' });
      const savePageLimit = page.getByRole('button', { name: 'Save Page limit' });
      await expect(pageLimitInput).toHaveValue('');
      await expect(savePageLimit).toBeDisabled();
      await pageLimitInput.fill('3');
      await savePageLimit.click();
      await expect(page.getByText('Campus Support: Page limit saved').last()).toBeVisible();
      expect(writes.at(-1).data).toEqual({ agentId: 'campus-agent', maxActiveConversations: 3 });
      await pageLimitInput.fill('');
      await savePageLimit.click();
      await expect(page.getByText('Campus Support: Page limit saved').last()).toBeVisible();
      await expect(page.getByText('Uses the agent-wide limit.')).toBeVisible();
      expect(writes.at(-1).data).toEqual({ agentId: 'campus-agent', maxActiveConversations: null });
    }
  });
}
