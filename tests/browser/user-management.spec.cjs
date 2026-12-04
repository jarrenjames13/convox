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
    const admin = account('ADMIN', 'campus-admin');
    let adminListRequests = 0;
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
        adminListRequests += 1;
        return route.fulfill({ json: [admin] });
      }
      if (request.method() === 'PATCH') {
        writes.push({ path, data: request.postDataJSON() });
        if (request.postDataJSON().maxActiveConversations) workloadLimit = request.postDataJSON().maxActiveConversations;
        if (path.endsWith('/status')) agent.isActive = false;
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
      await adminButton.click();
      await page.getByLabel('Last name').fill('Updated');
      await page.getByRole('button', { name: 'Save name' }).click();
      await expect(page.getByText('Name updated.')).toBeVisible();
      expect(writes).toEqual([{ path: '/api/v1/users/admins/campus-admin', data: { firstName: 'Test', lastName: 'Updated' } }]);
      await expect(page.getByRole('button', { name: 'Save workload limit' })).toHaveCount(0);
    } else {
      await expect(page.getByRole('button', { name: 'Create admin' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Manage campus-agent' }).click();
      await expect(adminButton).toHaveCount(0);
      expect(adminListRequests).toBe(0);
      await page.getByRole('button', { name: 'Disable account' }).click();
      expect(writes).toEqual([]);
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
