const { expect, test } = require('@playwright/test');

const AGENT_ID = '00000000-0000-4000-8000-000000000101';
const PAGE_ID = '00000000-0000-4000-8000-000000000102';
const CONVERSATION_ID = '00000000-0000-4000-8000-000000000103';
const CONTACT_ID = '00000000-0000-4000-8000-000000000104';
const MESSAGE_ID = '00000000-0000-4000-8000-000000000105';
const CREATED_AT = '2026-11-30T08:00:00.000Z';

const agent = {
  id: AGENT_ID,
  username: 'quick-reply-agent',
  email: 'quick-reply-agent@example.test',
  firstName: 'Quick',
  lastName: 'Reply',
  fullName: 'Quick Reply',
  preferredName: null,
  role: 'AGENT',
  isActive: true,
  mustChangePassword: false,
};

const page = { id: PAGE_ID, name: 'Convox Support' };

const conversation = {
  id: CONVERSATION_ID,
  pageId: PAGE_ID,
  contactId: CONTACT_ID,
  metaConversationId: 'synthetic-quick-reply-thread',
  assignedAgentId: AGENT_ID,
  status: 'ASSIGNED',
  assignedAt: CREATED_AT,
  openedAt: CREATED_AT,
  firstResponseAt: null,
  lastMessageAt: CREATED_AT,
  resolvedAt: null,
  closedAt: null,
  createdAt: CREATED_AT,
  updatedAt: CREATED_AT,
  isUnread: false,
  needsReply: true,
  lastInboundAt: CREATED_AT,
  replyDeadlineAt: null,
  replyDeadlineState: null,
  isReplyOverdue: false,
  contact: {
    id: CONTACT_ID,
    displayName: 'Quick Reply Customer',
    profilePictureUrl: null,
  },
  page,
  assignedAgent: { id: AGENT_ID, fullName: 'Quick Reply', role: 'AGENT' },
  assignments: [],
};

const inboundMessage = {
  id: MESSAGE_ID,
  conversationId: CONVERSATION_ID,
  direction: 'INBOUND',
  senderType: 'CUSTOMER',
  senderId: CONTACT_ID,
  messageType: 'TEXT',
  content: 'Can you help me?',
  metadata: null,
  sentAt: CREATED_AT,
  deliveredAt: null,
  readAt: null,
  createdAt: CREATED_AT,
};

async function installApi(context) {
  const calls = [];
  await context.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = request.method();
    let status = 200;
    let body = {};

    if (method === 'POST' && path === '/auth/login') {
      body = {
        accessToken: 'synthetic-quick-reply-agent-access',
        refreshToken: 'synthetic-quick-reply-agent-refresh',
        tokenType: 'Bearer',
        expiresIn: 900,
        user: agent,
      };
    } else if (method === 'POST' && path === '/auth/refresh') {
      body = {
        accessToken: 'synthetic-quick-reply-agent-access',
        refreshToken: 'synthetic-quick-reply-agent-refresh',
        tokenType: 'Bearer',
        expiresIn: 900,
        user: agent,
      };
    } else if (method === 'POST' && path === '/auth/logout') {
      status = 204;
    } else {
      const authorization = request.headers().authorization || '';
      if (authorization !== 'Bearer synthetic-quick-reply-agent-access') {
        status = 401;
        body = { error: { code: 'AUTH_REQUIRED', message: 'Sign in is required.', details: null } };
      } else if (method === 'GET' && path === '/agents/me/inbox-pages') {
        body = {
          items: [{ ...page, unreadCount: 0 }],
          selectedPageIds: [PAGE_ID],
        };
      } else if (method === 'GET' && path === '/conversations') {
        body = { items: [{ ...conversation, messages: [inboundMessage] }], total: 1, page: 1, limit: 25 };
      } else if (method === 'GET' && path === `/conversations/${CONVERSATION_ID}`) {
        body = conversation;
      } else if (
        method === 'GET' &&
        path === `/conversations/${CONVERSATION_ID}/reply-eligibility`
      ) {
        body = {
          allowed: false,
          reason: 'The Messenger reply window has expired.',
          expiresAt: '2026-11-29T08:00:00.000Z',
        };
      } else if (method === 'GET' && path === `/conversations/${CONVERSATION_ID}/messages`) {
        body = { items: [inboundMessage], nextCursor: null };
      } else if (method === 'POST' && path === `/conversations/${CONVERSATION_ID}/read`) {
        body = {
          conversationId: CONVERSATION_ID,
          lastReadMessageId: MESSAGE_ID,
          lastReadMessageAt: CREATED_AT,
        };
      } else if (method === 'GET' && path === `/pages/${PAGE_ID}/quick-replies`) {
        calls.push({ method, path });
        body = {
          items: [
            {
              id: '00000000-0000-4000-8000-000000000106',
              pageId: PAGE_ID,
              title: 'Greeting',
              content: 'Thanks for contacting Convox Support.',
              isEnabled: true,
              createdAt: CREATED_AT,
              updatedAt: CREATED_AT,
            },
          ],
        };
      } else if (path.startsWith(`/conversations/${CONVERSATION_ID}/messages`)) {
        calls.push({ method, path });
        status = 409;
        body = { error: { code: 'REPLY_WINDOW_EXPIRED', message: 'The Messenger reply window has expired.', details: null } };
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
  return calls;
}

test('agent inserts a shared quick reply while server eligibility keeps sending disabled', async ({ page, context }) => {
  const calls = await installApi(context);
  await context.route('**/socket.io/**', (route) => route.abort());
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(agent.username);
  await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/\/inbox$/);

  await page.goto(`/inbox/${CONVERSATION_ID}`);
  await expect(page.getByRole('heading', { name: 'Quick Reply Customer' })).toBeVisible();
  await expect(page.getByText('via Convox Support')).toBeVisible();

  const draft = page.getByLabel('Reply message');
  await draft.press('/');
  const savedReplies = page.getByRole('dialog', { name: 'Saved quick replies' });
  const search = savedReplies.getByRole('searchbox');
  await expect(search).toBeFocused();
  await search.fill('Greeting');
  await expect(savedReplies.getByText('Greeting', { exact: true })).toBeVisible();
  await search.press('Enter');

  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue(
    'Thanks for contacting Convox Support.',
  );
  await expect(page.getByText('The Messenger reply window has expired.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeDisabled();
  expect(calls).toContainEqual({ method: 'GET', path: `/pages/${PAGE_ID}/quick-replies` });
  expect(calls.some((call) => call.method === 'POST' && call.path.endsWith('/messages'))).toBe(false);
});
