const { expect, test } = require('@playwright/test');

const pages = [
  { id: 'active-support', name: 'Campus Support', isActive: true },
  { id: 'inactive-outreach', name: 'Campus Outreach', isActive: false },
  { id: 'active-admissions', name: 'Campus Admissions', isActive: true },
];

for (const [path, title] of [
  ['/dashboard', 'Dashboard'],
  ['/reports/page-telemetry', 'Page Telemetry'],
  ['/reports/agent-handoffs', 'Agent Handoffs'],
]) {
  test(`${title} offers active Pages and clears inactive selections`, async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('convox.refresh-token', 'synthetic-report-refresh'));
    await page.route('**/api/v1/**', async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname.endsWith('/auth/refresh')) {
        return route.fulfill({
          json: {
            accessToken: 'synthetic-report-access',
            refreshToken: 'synthetic-report-rotated',
            expiresIn: 900,
            user: { id: 'report-admin', username: 'report-admin', role: 'ADMIN', isActive: true, mustChangePassword: false },
          },
        });
      }
      if (pathname.endsWith('/pages') && !pathname.includes('/analytics/')) {
        return route.fulfill({ json: pages });
      }
      return route.fulfill({ status: 503, json: { error: { message: 'Synthetic report availability' } } });
    });

    await page.goto(`${path}?pageIds=inactive-outreach&pageIds=active-support`);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    const currentIds = () => new URL(page.url()).searchParams.getAll('pageIds');
    await expect.poll(currentIds).toEqual(['active-support']);
    await page.getByRole('button', { name: 'Pages Campus Support' }).click();
    const picker = page.getByRole('group', { name: 'Filter report by Pages' });
    await expect(picker.getByRole('checkbox', { name: 'Campus Support' })).toBeChecked();
    await expect(picker.getByRole('checkbox', { name: 'Campus Admissions' })).toBeVisible();
    await expect(picker.getByRole('checkbox', { name: 'Campus Outreach' })).toHaveCount(0);
    await picker.getByRole('button', { name: 'Select all', exact: true }).click();
    await expect.poll(currentIds).toEqual(['active-support', 'active-admissions']);
  });
}
