const { expect, test } = require('@playwright/test');

const AGENT_USERNAME = 'postgres-browser-agent';
const AGENT_PASSWORD = 'PostgresBrowser-Agent-42!';
const PAGE_NAME = 'Convox PostgreSQL Acceptance Page';
const DIAGNOSTICS_URL = 'http://127.0.0.1:4011/state';

async function readDiagnostics(request) {
  const response = await request.get(DIAGNOSTICS_URL);
  expect(
    response.ok(),
    `Acceptance diagnostics endpoint returned HTTP ${response.status()}`,
  ).toBeTruthy();
  return response.json();
}

test('signed-in agent preserves a draft and stores one real PostgreSQL reply', async ({
  page,
  request,
}) => {
  const initial = await readDiagnostics(request);
  expect(initial.pageName).toBe(PAGE_NAME);
  expect(initial.metaSendCount).toBe(0);
  expect(initial.outboundMessageCount).toBe(0);
  expect(initial.outboundMessageText).toBeNull();

  await page.goto('/login');
  await page.getByLabel('Username or email').fill(AGENT_USERNAME);
  await page.getByLabel('Password', { exact: true }).fill(AGENT_PASSWORD);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(page).toHaveURL(/\/inbox(?:\/[^/]+)?$/);
  await expect(page.getByRole('heading', { name: 'Assigned conversations' })).toBeVisible();

  const assignedConversation = page
    .locator('.inbox-conversation-list li')
    .filter({ hasText: PAGE_NAME });
  await expect(assignedConversation).toHaveCount(1);
  await assignedConversation.getByRole('button').click();
  await expect(page).toHaveURL(new RegExp(`/inbox/${initial.conversationId}$`));

  await expect(page.getByText(`via ${PAGE_NAME}`, { exact: true })).toBeVisible();
  const history = page.getByRole('region', { name: 'Conversation message history' });
  await expect(history.getByText(initial.inboundText, { exact: true })).toBeVisible();

  const composer = page.getByLabel('Reply message');
  const draft = 'A draft preserved across the PostgreSQL acceptance reload.';
  await composer.fill(draft);
  await page.reload();

  await expect(page.getByRole('heading', { name: initial.contactName })).toBeVisible();
  await expect(page.getByText(`via ${PAGE_NAME}`, { exact: true })).toBeVisible();
  await expect(page.getByLabel('Reply message')).toHaveValue(draft);

  const reply = `PostgreSQL browser acceptance reply ${new Date().toISOString()}`;
  await page.getByLabel('Reply message').fill(reply);
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeEnabled();
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByText('Reply sent.', { exact: true })).toBeVisible({ timeout: 30_000 });

  await page.reload();
  await expect(page.getByRole('heading', { name: initial.contactName })).toBeVisible();
  const reloadedHistory = page.getByRole('region', { name: 'Conversation message history' });
  await expect(reloadedHistory.getByText(reply, { exact: true })).toHaveCount(1);

  await expect.poll(async () => {
    const state = await readDiagnostics(request);
    return {
      metaSendCount: state.metaSendCount,
      outboundMessageCount: state.outboundMessageCount,
      outboundMessageText: state.outboundMessageText,
    };
  }, { timeout: 30_000 }).toEqual({
    metaSendCount: 1,
    outboundMessageCount: 1,
    outboundMessageText: reply,
  });
});
