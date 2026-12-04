const { expect, test } = require('@playwright/test');

test('password recovery request always shows the neutral confirmation', async ({
  page,
  context,
}) => {
  let submittedIdentifier;
  await context.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (
      request.method() === 'POST' &&
      url.pathname === '/api/v1/auth/password-recovery'
    ) {
      submittedIdentifier = request.postDataJSON().identifier;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          message:
            'If an active account matches those details, password reset instructions will be sent.',
        }),
      });
      return;
    }
    await route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
  });

  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await page.getByLabel('Username or email').fill('recovery-agent@example.test');
  await page.getByRole('button', { name: 'Send reset link' }).click();

  await expect(
    page.getByText(
      /If an active account matches and a reset can be sent/,
    ),
  ).toBeVisible();
  expect(submittedIdentifier).toBe('recovery-agent@example.test');
  await expect(page.getByRole('button', { name: /Try again in/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Use a different username or email' }).click();
  await expect(page.getByLabel('Username or email')).toBeFocused();
  await expect(page.getByLabel('Username or email')).toHaveValue('');
  await expect(page.getByRole('button', { name: /Try again in/ })).toBeDisabled();
});

test('password reset consumes its token and confirms success', async ({
  page,
  context,
}) => {
  let submittedPayload;
  await context.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (
      request.method() === 'POST' &&
      url.pathname === '/api/v1/auth/password-recovery/reset'
    ) {
      submittedPayload = request.postDataJSON();
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
  });

  await page.goto('/reset-password?token=synthetic-one-time-token');
  await page.getByLabel('New password', { exact: true }).fill('New-Synthetic-Password-42!');
  await page.getByLabel('Confirm new password').fill('New-Synthetic-Password-42!');
  await page.getByRole('button', { name: 'Reset password' }).click();

  await expect(
    page.getByText('Your password has been reset. Sign in with the new password.'),
  ).toBeVisible();
  expect(submittedPayload).toEqual({
    token: 'synthetic-one-time-token',
    newPassword: 'New-Synthetic-Password-42!',
    confirmNewPassword: 'New-Synthetic-Password-42!',
  });
});

test('recovery respects Retry-After and lets the user retry', async ({ page }) => {
  await page.route('**/api/v1/auth/password-recovery', (route) =>
    route.fulfill({
      status: 429,
      headers: { 'Retry-After': '8' },
      json: { error: { message: 'Rate limited' } },
    }),
  );
  await page.clock.install();
  await page.goto('/forgot-password');
  const identifier = page.getByLabel('Username or email');
  await identifier.fill('sample@example.test');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('alert')).toContainText('Too many requests');
  await expect(page.getByRole('button', { name: /Try again in [78]s/ })).toBeDisabled();
  await page.clock.fastForward(9_000);
  await expect(page.getByRole('button', { name: 'Send reset link' })).toBeEnabled();
  await expect(identifier).toHaveValue('sample@example.test');
});
