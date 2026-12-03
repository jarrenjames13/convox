const { expect, test } = require('@playwright/test');

const adminSession = {
  accessToken: 'synthetic-mobile-admin-access',
  refreshToken: 'synthetic-mobile-admin-refresh',
  tokenType: 'Bearer',
  expiresIn: 900,
  user: {
    id: 'synthetic-mobile-admin-id',
    username: 'mobile-admin',
    email: 'mobile-admin@example.test',
    firstName: 'Mobile',
    lastName: 'Admin',
    fullName: 'Mobile Admin',
    preferredName: null,
    role: 'SUPER_ADMIN',
    isActive: true,
    mustChangePassword: false,
  },
};

function makeDraft(input = {}) {
  return {
    id: 'synthetic-mobile-release-42',
    platform: 'android',
    channel: 'production',
    version: '1.2.0',
    buildNumber: 42,
    releaseNotes: 'Fixes sign-in and inbox refresh.',
    minimumOsVersion: 'Android 8.0',
    packageName: 'com.convox.messenger',
    sha256: 'a'.repeat(64),
    sizeBytes: 14320128,
    signingCertificateSha256: 'b'.repeat(64),
    externalUrl: 'https://downloads.example.test/convox-1.2.0.apk',
    downloadPath: null,
    status: 'DRAFT',
    verificationState: 'UNVERIFIED',
    externalAccessVerified: false,
    verificationMessage: null,
    verifiedAt: null,
    publishedAt: null,
    ...input,
  };
}

async function installApiMocks(page) {
  const state = {
    draft: null,
    published: [],
    minimumSupportedBuild: null,
    calls: [],
  };
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    let status = 200;
    let payload = {};

    if (path.endsWith('/auth/login')) {
      payload = adminSession;
    } else if (path.endsWith('/auth/refresh')) {
      payload = adminSession;
    } else if (path.endsWith('/auth/me')) {
      payload = { user: adminSession.user };
    } else if (path.endsWith('/auth/logout')) {
      status = 204;
    } else if (path.endsWith('/agents/me/inbox-pages')) {
      payload = { pages: [], selectedPageIds: [] };
    } else if (path.endsWith('/mobile/releases/manage')) {
      payload = state.draft ? [state.draft] : [];
    } else if (path.endsWith('/mobile/releases') && method === 'GET') {
      const channel = url.searchParams.get('channel') || 'production';
      payload = state.published.filter((release) => release.channel === channel);
    } else if (path.endsWith('/mobile/releases') && method === 'POST') {
      state.calls.push({ method, path, body: request.postDataJSON() });
      state.draft = makeDraft(request.postDataJSON());
      payload = state.draft;
      status = 201;
    } else if (path.endsWith('/mobile/update-policy') && method === 'GET') {
      const channel = url.searchParams.get('channel') || 'production';
      const channelReleases = state.published.filter((release) => release.channel === channel);
      const minimumRelease = channelReleases.find(
        (release) => release.buildNumber === state.minimumSupportedBuild,
      ) || null;
      payload = {
        platform: 'android',
        channel,
        latestRelease: channelReleases[0] || null,
        requiredUpdate: minimumRelease !== null,
        minimumSupportedBuild: state.minimumSupportedBuild,
        minimumRelease,
      };
    } else if (path.endsWith('/mobile/update-policy') && method === 'PUT') {
      const body = request.postDataJSON();
      state.calls.push({ method, path, body });
      state.minimumSupportedBuild = body.minimumSupportedBuild;
      payload = {
        platform: body.platform,
        channel: body.channel,
        requiredUpdate: body.minimumSupportedBuild !== null,
        minimumSupportedBuild: body.minimumSupportedBuild,
        minimumRelease: state.published.find(
          (release) => release.buildNumber === body.minimumSupportedBuild,
        ) || null,
      };
    } else if (/\/mobile\/releases\/[^/]+\/verify$/.test(path)) {
      state.calls.push({ method, path, body: request.postDataJSON() });
      state.draft = {
        ...state.draft,
        verificationState: 'VERIFIED_MANUAL',
        externalAccessVerified: true,
        verifiedAt: '2026-12-01T00:00:00.000Z',
      };
      payload = state.draft;
    } else if (/\/mobile\/releases\/[^/]+\/publish$/.test(path)) {
      state.calls.push({ method, path, body: request.postDataJSON() });
      state.draft = {
        ...state.draft,
        status: 'PUBLISHED',
        publishedAt: '2026-12-01T00:00:00.000Z',
        downloadPath: `/api/v1/mobile/releases/${state.draft.id}/download`,
      };
      state.published = [state.draft, ...state.published];
      payload = state.draft;
    }

    await route.fulfill({
      status,
      contentType: 'application/json',
      body: status === 204 ? '' : JSON.stringify(payload),
    });
  });
  return state;
}

test('Super Admin creates, manually verifies, publishes, and rolls back an Android release policy', async ({ page }) => {
  const api = await installApiMocks(page);
  await page.goto('/login');
  await page.getByLabel('Username or email').fill('mobile-admin');
  await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await page.goto('/mobile-app');
  await expect(page.getByRole('heading', { name: 'Release management' })).toBeVisible();

  await page.locator('#release-version').fill('1.2.0');
  await page.locator('#release-build-number').fill('42');
  await page.locator('#release-package-name').fill('com.convox.messenger');
  await page.locator('#release-external-url').fill('https://downloads.example.test/convox-1.2.0.apk');
  await page.locator('#release-size').fill('14320128');
  await page.locator('#release-sha256').fill('a'.repeat(64));
  await page.locator('#release-signing-certificate').fill('b'.repeat(64));
  await page.locator('#release-notes').fill('Fixes sign-in and inbox refresh.');
  await page.getByRole('button', { name: 'Create draft' }).click();

  const draftCard = page.locator('.mobile-release-draft').filter({ hasText: '1.2.0' });
  await expect(draftCard).toContainText('Unverified');
  await expect(draftCard.getByRole('link', { name: 'Open APK download link' })).toHaveAttribute(
    'href',
    'https://downloads.example.test/convox-1.2.0.apk',
  );
  await expect(page.getByText('No Android releases are published for the production channel yet.')).toBeVisible();
  await draftCard.getByText('Record manual APK comparison').click();
  await draftCard.locator('[id^="verify-package-"]').fill('com.convox.messenger');
  await draftCard.locator('[id^="verify-version-"]').fill('1.2.0');
  await draftCard.locator('[id^="verify-build-"]').fill('42');
  await draftCard.locator('[id^="verify-size-"]').fill('14320128');
  await draftCard.locator('[id^="verify-sha-"]').fill('a'.repeat(64));
  await draftCard.locator('[id^="verify-cert-"]').fill('b'.repeat(64));
  await draftCard.locator('[id^="verify-access-"]').check();
  await draftCard.getByRole('button', { name: 'Record manual verification' }).click();
  await expect(draftCard).toContainText('Manual comparison recorded');

  await draftCard.getByLabel('Reason for publishing').fill('Approved Android production build 42');
  await draftCard.getByRole('button', { name: 'Publish release' }).click();
  await expect(page.getByRole('heading', { name: 'Version 1.2.0' })).toBeVisible();
  await expect(page.getByText('Latest release: 1.2.0 · build 42')).toBeVisible();
  expect(api.calls.find((call) => call.path.endsWith('/publish'))?.body).toEqual({
    reason: 'Approved Android production build 42',
  });

  await page.getByLabel('Minimum supported build').fill('42');
  await page.getByLabel('Reason for this change').fill('Block builds with the Android sign-in defect');
  const setMinimumButton = page.getByRole('button', { name: 'Set minimum build' });
  await expect(setMinimumButton).toBeEnabled();
  await setMinimumButton.click();
  await expect(page.getByRole('heading', { name: 'Required update enabled' })).toBeVisible();
  expect(api.calls.find((call) => call.method === 'PUT')?.body.minimumSupportedBuild).toBe(42);

  await page.getByLabel('Minimum supported build').fill('');
  await page.getByLabel('Reason for this change').fill('Rollback after the fixed build is withdrawn');
  await page.getByRole('button', { name: 'Disable forced update' }).click();
  await expect(page.getByRole('heading', { name: 'No forced update' })).toBeVisible();
  expect(api.calls.filter((call) => call.method === 'PUT').at(-1)?.body).toMatchObject({
    minimumSupportedBuild: null,
    reason: 'Rollback after the fixed build is withdrawn',
  });
});
