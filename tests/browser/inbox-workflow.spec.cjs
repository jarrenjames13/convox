const { expect, test } = require('@playwright/test');

const AGENT_ID = '00000000-0000-4000-8000-000000000001';
const SECOND_AGENT_ID = '00000000-0000-4000-8000-000000000002';
const PAGE_ONE_ID = '00000000-0000-4000-8000-000000000010';
const PAGE_TWO_ID = '00000000-0000-4000-8000-000000000011';
const CONVERSATION_ONE_ID = '00000000-0000-4000-8000-000000000020';
const CONVERSATION_TWO_ID = '00000000-0000-4000-8000-000000000021';
const OLDER_MESSAGE_ID = '00000000-0000-4000-8000-000000000030';
const LATEST_MESSAGE_ID = '00000000-0000-4000-8000-000000000031';
const REPLY_MESSAGE_ID = '00000000-0000-4000-8000-000000000032';
const ASSIGNMENT_ID = '00000000-0000-4000-8000-000000000040';
const CREATED_AT = '2026-11-28T02:00:00.000Z';

const pages = [
  {
    id: PAGE_ONE_ID,
    metaPageId: 'synthetic-meta-page-1',
    name: 'Convox Support',
    category: 'Business',
    isActive: true,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  },
  {
    id: PAGE_TWO_ID,
    metaPageId: 'synthetic-meta-page-2',
    name: 'Convox Sales',
    category: 'Business',
    isActive: true,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  },
];

const agentUsers = [
  {
    id: AGENT_ID,
    username: 'browser-agent',
    email: 'browser-agent@example.test',
    firstName: 'Browser',
    lastName: 'Agent',
    fullName: 'Browser Agent',
    preferredName: null,
    role: 'AGENT',
    isActive: true,
    mustChangePassword: false,
  },
  {
    id: SECOND_AGENT_ID,
    username: 'second-agent',
    email: 'second-agent@example.test',
    firstName: 'Second',
    lastName: 'Agent',
    fullName: 'Second Agent',
    preferredName: null,
    role: 'AGENT',
    isActive: true,
    mustChangePassword: false,
  },
];

function sessionFor(user) {
  const tokenSuffix = user.role === 'AGENT' ? 'agent' : 'supervisor';
  return {
    accessToken: `synthetic-${tokenSuffix}-access-token`,
    refreshToken: `synthetic-${tokenSuffix}-refresh-token`,
    tokenType: 'Bearer',
    expiresIn: 900,
    user,
  };
}

function pageFor(id) {
  const page = pages.find((item) => item.id === id);
  return { id: page.id, name: page.name };
}

function message({ id, conversationId, content, direction, senderType, senderId, sentAt }) {
  return {
    id,
    conversationId,
    direction,
    senderType,
    senderId,
    messageType: 'TEXT',
    content,
    metadata: null,
    sentAt,
    deliveredAt: null,
    readAt: null,
    createdAt: sentAt,
  };
}

function createServer({
  expiredReplyWindow = false,
  humanAgentConfirmationRequired = false,
  sendStatuses = ['SENT'],
  attemptLookupDelayMs = 0,
  sendResponseDelayMs = 0,
} = {}) {
  const selectedPageIds = new Map([[AGENT_ID, [PAGE_ONE_ID]]]);
  const assignments = [];
  const statusChanges = [];
  const sends = [];
  const attemptLookups = [];
  const attemptLookupResponses = [];
  const attemptStatuses = new Map();
  const attemptMessages = new Map();
  const replyEligibilityLookups = [];
  const listQueries = [];
  let sentReply = null;

  const conversations = [
    {
      id: CONVERSATION_ONE_ID,
      pageId: PAGE_ONE_ID,
      contactId: '00000000-0000-4000-8000-000000000050',
      metaConversationId: 'synthetic-thread-1',
      contact: {
        id: '00000000-0000-4000-8000-000000000050',
        displayName: 'Synthetic Customer',
        profilePictureUrl: null,
      },
      page: pageFor(PAGE_ONE_ID),
      assignedAgentId: AGENT_ID,
      assignedAgent: { id: AGENT_ID, fullName: 'Browser Agent', role: 'AGENT' },
      status: 'ASSIGNED',
      assignedAt: CREATED_AT,
      openedAt: CREATED_AT,
      firstResponseAt: null,
      lastMessageAt: CREATED_AT,
      resolvedAt: null,
      closedAt: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      isUnread: true,
      needsReply: true,
      lastInboundAt: CREATED_AT,
      replyDeadlineAt: null,
      replyDeadlineState: null,
      isReplyOverdue: false,
      assignments: [],
      eligibility: expiredReplyWindow
        ? {
            allowed: false,
            reason: 'The Messenger reply window has expired.',
            expiresAt: '2026-11-27T02:00:00.000Z',
            humanAgentConfirmationRequired: false,
          }
        : {
            allowed: true,
            reason: null,
            expiresAt: '2026-11-29T02:00:00.000Z',
            humanAgentConfirmationRequired,
          },
      messages: [
        message({
          id: OLDER_MESSAGE_ID,
          conversationId: CONVERSATION_ONE_ID,
          content: 'Earlier customer question',
          direction: 'INBOUND',
          senderType: 'CUSTOMER',
          senderId: '00000000-0000-4000-8000-000000000050',
          sentAt: '2026-11-28T01:00:00.000Z',
        }),
        message({
          id: LATEST_MESSAGE_ID,
          conversationId: CONVERSATION_ONE_ID,
          content: 'Latest customer question',
          direction: 'INBOUND',
          senderType: 'CUSTOMER',
          senderId: '00000000-0000-4000-8000-000000000050',
          sentAt: CREATED_AT,
        }),
      ],
    },
    {
      id: CONVERSATION_TWO_ID,
      pageId: PAGE_TWO_ID,
      contactId: '00000000-0000-4000-8000-000000000051',
      metaConversationId: 'synthetic-thread-2',
      contact: {
        id: '00000000-0000-4000-8000-000000000051',
        displayName: 'Sales Customer',
        profilePictureUrl: null,
      },
      page: pageFor(PAGE_TWO_ID),
      assignedAgentId: AGENT_ID,
      assignedAgent: { id: AGENT_ID, fullName: 'Browser Agent', role: 'AGENT' },
      status: 'WAITING_CUSTOMER',
      assignedAt: CREATED_AT,
      openedAt: CREATED_AT,
      firstResponseAt: null,
      lastMessageAt: CREATED_AT,
      resolvedAt: null,
      closedAt: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      isUnread: false,
      needsReply: false,
      lastInboundAt: CREATED_AT,
      replyDeadlineAt: null,
      replyDeadlineState: null,
      isReplyOverdue: false,
      assignments: [],
      eligibility: {
        allowed: false,
        reason: 'The customer has not replied yet.',
        expiresAt: null,
        humanAgentConfirmationRequired: false,
      },
      messages: [
        message({
          id: '00000000-0000-4000-8000-000000000033',
          conversationId: CONVERSATION_TWO_ID,
          content: 'We will follow up shortly.',
          direction: 'OUTBOUND',
          senderType: 'PAGE',
          senderId: null,
          sentAt: CREATED_AT,
        }),
      ],
    },
  ];

  function userForToken(token) {
    if (token === 'synthetic-agent-access-token') return agentUsers[0];
    if (token === 'synthetic-supervisor-access-token') {
      return {
        id: '00000000-0000-4000-8000-000000000003',
        username: 'browser-supervisor',
        email: 'browser-supervisor@example.test',
        firstName: 'Browser',
        lastName: 'Supervisor',
        fullName: 'Browser Supervisor',
        preferredName: null,
        role: 'SUPER_ADMIN',
        isActive: true,
        mustChangePassword: false,
      };
    }
    return null;
  }

  function recordFor(id) {
    return conversations.find((item) => item.id === id);
  }

  function detail(record) {
    return {
      id: record.id,
      pageId: record.pageId,
      contactId: record.contactId,
      metaConversationId: record.metaConversationId,
      assignedAgentId: record.assignedAgentId,
      status: record.status,
      assignedAt: record.assignedAt,
      openedAt: record.openedAt,
      firstResponseAt: record.firstResponseAt,
      lastMessageAt: record.lastMessageAt,
      resolvedAt: record.resolvedAt,
      closedAt: record.closedAt,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      isUnread: record.isUnread,
      needsReply: record.needsReply,
      lastInboundAt: record.lastInboundAt,
      replyDeadlineAt: record.replyDeadlineAt,
      replyDeadlineState: record.replyDeadlineState,
      isReplyOverdue: record.isReplyOverdue,
      contact: record.contact,
      page: record.page,
      assignedAgent: record.assignedAgent,
      assignments: record.assignments,
    };
  }

  function summary(record) {
    return { ...detail(record), messages: record.messages.slice(-1).map((item) => ({
      id: item.id,
      direction: item.direction,
      messageType: item.messageType,
      content: item.content,
      sentAt: item.sentAt,
    })) };
  }

  function error(statusCode, code, messageText) {
    return {
      status: statusCode,
      body: { error: { code, message: messageText, details: null } },
    };
  }

  async function handle(request) {
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = request.method();
    const body = request.postDataJSON?.() ?? {};
    const token = (request.headers().authorization ?? '').replace(/^Bearer\s+/i, '');
    const user = userForToken(token);

    if (method === 'POST' && path === '/auth/login') {
      const login = body.identifier ?? body.usernameOrEmail ?? body.username ?? '';
      const loginUser = String(login).toLowerCase().includes('supervisor')
        ? userForToken('synthetic-supervisor-access-token')
        : agentUsers[0];
      return { status: 200, body: sessionFor(loginUser) };
    }
    if (method === 'POST' && path === '/auth/refresh') {
      const refreshToken = body.refreshToken;
      const refreshedUser = refreshToken === 'synthetic-supervisor-refresh-token'
        ? userForToken('synthetic-supervisor-access-token')
        : refreshToken === 'synthetic-agent-refresh-token'
          ? agentUsers[0]
          : null;
      return refreshedUser
        ? { status: 200, body: sessionFor(refreshedUser) }
        : error(401, 'AUTH_INVALID_REFRESH_TOKEN', 'The refresh token is invalid.');
    }
    if (method === 'POST' && path === '/auth/logout') return { status: 204, body: null };

    if (!user) return error(401, 'AUTH_REQUIRED', 'Sign in is required.');

    if (method === 'GET' && path === '/pages') {
      return { status: 200, body: pages };
    }
    if (method === 'GET' && path === '/agents/me/inbox-pages') {
      const selected = selectedPageIds.get(user.id) ?? [];
      return {
        status: 200,
        body: {
          items: pages.map((page) => ({ id: page.id, name: page.name, unreadCount: 1 })),
          selectedPageIds: selected,
        },
      };
    }
    if (method === 'PUT' && path === '/agents/me/inbox-pages') {
      const selected = Array.isArray(body.selectedPageIds) ? body.selectedPageIds : [];
      selectedPageIds.set(user.id, selected);
      return {
        status: 200,
        body: {
          items: pages.map((page) => ({ id: page.id, name: page.name, unreadCount: 1 })),
          selectedPageIds: selected,
        },
      };
    }
    if (method === 'GET' && path === '/agents') {
      const summaries = agentUsers.map((item) => ({
        userId: item.id,
        presenceStatus: 'ONLINE',
        acceptingConversations: true,
        maxActiveConversations: 10,
        lastSeenAt: CREATED_AT,
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
        user: item,
      }));
      return { status: 200, body: summaries };
    }
    const pageAgentsPath = path.match(/^\/pages\/([^/]+)\/agents$/);
    if (method === 'GET' && pageAgentsPath) {
      const memberships = agentUsers.map((item) => ({
        pageId: pageAgentsPath[1],
        agentId: item.id,
        isEnabled: true,
        maxActiveConversations: 10,
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
        agent: {
          presenceStatus: 'ONLINE',
          acceptingConversations: true,
          maxActiveConversations: 10,
          user: {
            id: item.id,
            email: item.email,
            firstName: item.firstName,
            lastName: item.lastName,
            fullName: item.fullName,
            isActive: item.isActive,
          },
        },
      }));
      return { status: 200, body: memberships };
    }
    if (method === 'GET' && path === '/conversations') {
      const query = Object.fromEntries(url.searchParams.entries());
      const requestedPageIds = url.searchParams.getAll('pageIds');
      listQueries.push({ ...query, pageIds: requestedPageIds });
      const allowedPages = user.role === 'AGENT'
        ? (selectedPageIds.get(user.id) ?? [])
        : pages.map((item) => item.id);
      const filtered = conversations.filter((record) => {
        if (user.role === 'AGENT' && record.assignedAgentId !== user.id) return false;
        if (query.status && query.status !== record.status) return false;
        if (requestedPageIds.length && !requestedPageIds.includes(record.pageId)) return false;
        if (!requestedPageIds.length && user.role === 'AGENT' && allowedPages.length && !allowedPages.includes(record.pageId)) return false;
        if (query.unreadOnly === 'true' && !record.isUnread) return false;
        if (query.needsReplyOnly === 'true' && !record.needsReply) return false;
        if (query.search && !record.contact.displayName.toLowerCase().includes(query.search.toLowerCase())) return false;
        return true;
      });
      const pageNumber = Number(query.page ?? 1);
      const limit = Number(query.limit ?? 50);
      return {
        status: 200,
        body: {
          items: filtered.slice((pageNumber - 1) * limit, pageNumber * limit).map(summary),
          total: filtered.length,
          page: pageNumber,
          limit,
        },
      };
    }

    const conversationPath = path.match(/^\/conversations\/([^/]+)(?:\/(.*))?$/);
    if (conversationPath) {
      const record = recordFor(conversationPath[1]);
      const action = conversationPath[2] ?? '';
      if (!record) return error(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      if (user.role === 'AGENT' && record.assignedAgentId !== user.id) {
        return error(403, 'CONVERSATION_NOT_ASSIGNED', 'This conversation is assigned to another agent.');
      }
      if (method === 'GET' && action === '') {
        return { status: 200, body: detail(record) };
      }
      if (method === 'GET' && action === 'reply-eligibility') {
        replyEligibilityLookups.push(record.id);
        return { status: 200, body: record.eligibility };
      }
      if (method === 'POST' && action === 'read') {
        return { status: 200, body: { conversationId: record.id, lastReadMessageId: LATEST_MESSAGE_ID, lastReadMessageAt: CREATED_AT } };
      }
      if (method === 'GET' && action === 'messages') {
        const before = url.searchParams.get('before');
        if (before) {
          return { status: 200, body: { items: record.messages.filter((item) => item.id === OLDER_MESSAGE_ID), nextCursor: null } };
        }
        const recent = record.messages.filter((item) => item.id !== OLDER_MESSAGE_ID);
        return {
          status: 200,
          body: { items: recent, nextCursor: record.messages.some((item) => item.id === OLDER_MESSAGE_ID) ? OLDER_MESSAGE_ID : null },
        };
      }
      if (method === 'POST' && action === 'messages') {
        sends.push({ conversationId: record.id, ...body });
        const status = sendStatuses[
          Math.min(sends.length - 1, sendStatuses.length - 1)
        ];
        if (sendResponseDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, sendResponseDelayMs));
        }
        attemptStatuses.set(body.requestId, status);
        attemptMessages.set(
          body.requestId,
          status === 'FAILED' ? 'Meta rejected the reply.' : null,
        );
        if (status === 'SENT' && !sentReply) {
          sentReply = message({
            id: REPLY_MESSAGE_ID,
            conversationId: record.id,
            content: body.text,
            direction: 'OUTBOUND',
            senderType: 'PAGE',
            senderId: null,
            sentAt: '2026-11-28T03:00:00.000Z',
          });
          record.messages.push(sentReply);
        }
        return {
          status: 202,
          body: {
            attempt: {
              id: '00000000-0000-4000-8000-000000000060',
              requestId: body.requestId,
              status,
              errorCode: status === 'FAILED' ? 'FACEBOOK_SEND_FAILED' : null,
              message: attemptMessages.get(body.requestId),
            },
          },
        };
      }
      if (method === 'POST' && action === 'assign') {
        const previousAgentId = record.assignedAgentId;
        record.assignedAgentId = body.agentId;
        const nextAgent = agentUsers.find((item) => item.id === body.agentId);
        record.assignedAgent = { id: body.agentId, fullName: nextAgent.fullName, role: 'AGENT' };
        record.assignments.push({
          id: ASSIGNMENT_ID,
          conversationId: record.id,
          fromAgentId: previousAgentId,
          toAgentId: body.agentId,
          assignmentType: 'MANUAL',
          assignedByUserId: user.id,
          reason: body.reason ?? null,
          createdAt: '2026-11-28T03:05:00.000Z',
          fromAgent: { id: previousAgentId, fullName: 'Browser Agent' },
          toAgent: { id: body.agentId, fullName: nextAgent.fullName },
          assignedBy: { id: user.id, fullName: user.fullName },
        });
        assignments.push({ conversationId: record.id, fromAgentId: previousAgentId, toAgentId: body.agentId });
        return {
          status: 201,
          body: {
            status: 'assigned',
            conversationId: record.id,
            pageId: record.pageId,
            fromAgentId: previousAgentId,
            toAgentId: body.agentId,
            assignmentType: 'MANUAL',
          },
        };
      }
      if (method === 'PATCH' && action === 'status') {
        statusChanges.push({ conversationId: record.id, status: body.status });
        record.status = body.status;
        record.needsReply = body.status === 'ASSIGNED' || body.status === 'IN_PROGRESS';
        record.resolvedAt = body.status === 'RESOLVED' ? '2026-11-28T03:10:00.000Z' : null;
        return { status: 200, body: detail(record) };
      }
      if (method === 'GET' && /^message-attempts\//.test(action)) {
        const requestId = action.split('/')[1];
        attemptLookups.push(requestId);
        const status = attemptStatuses.get(requestId) ?? 'PENDING';
        if (status === 'PENDING' && attemptLookupDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, attemptLookupDelayMs));
        }
        attemptLookupResponses.push({ requestId, status });
        return {
          status: 200,
          body: {
            attempt: {
              id: '00000000-0000-4000-8000-000000000060',
              requestId,
              status,
              errorCode:
                status === 'FAILED'
                  ? 'FACEBOOK_SEND_FAILED'
                  : null,
              message: attemptMessages.get(requestId) ?? null,
            },
          },
        };
      }
    }

    return error(404, 'SYNTHETIC_ROUTE_NOT_FOUND', `No synthetic route for ${method} ${path}.`);
  }

  return {
    handle,
    assignments,
    listQueries,
    sends,
    attemptLookups,
    attemptLookupResponses,
    attemptStatuses,
    replyEligibilityLookups,
    statusChanges,
  };
}

async function installSyntheticApi(context, server) {
  await context.route('**/api/v1/**', async (route) => {
    const response = await server.handle(route.request());
    await route.fulfill({
      status: response.status,
      contentType: 'application/json',
      body: response.body === null ? '' : JSON.stringify(response.body),
    });
  });
  await context.route('**/socket.io/**', (route) => route.abort());
}

async function signIn(page, username = 'browser-agent') {
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password').fill('synthetic-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/\/inbox(?:\/[^/]+)?$/);
}

async function waitForReplyEligibility(page, server, allowed = true, afterCount = 0) {
  await expect
    .poll(
      () =>
        server.replyEligibilityLookups.filter(
          (conversationId) => conversationId === CONVERSATION_ONE_ID,
        ).length,
      { timeout: 15_000 },
    )
    .toBeGreaterThan(afterCount);
  if (!allowed) {
    await expect(page.getByRole('button', { name: 'Send reply' })).toBeDisabled({
      timeout: 15_000,
    });
  }
}

async function waitForSendStatus(server, index, status) {
  await expect
    .poll(() => server.sends.length, { timeout: 15_000 })
    .toBeGreaterThan(index);
  const requestId = server.sends[index]?.requestId;
  await expect
    .poll(() => server.attemptStatuses.get(requestId), { timeout: 15_000 })
    .toBe(status);
}

test('agent filters assigned work, pages history, replies once, and resolves the conversation', async ({ page, context }) => {
  const server = createServer();
  await installSyntheticApi(context, server);
  await signIn(page);

  await expect(page.getByRole('button', { name: /Synthetic Customer/ })).toBeVisible();
  await page.selectOption('#inbox-status-filter', 'ASSIGNED');
  await expect.poll(() => server.listQueries.at(-1)?.status).toBe('ASSIGNED');
  await page.getByRole('button', { name: 'Needs reply', exact: true }).click();
  await expect.poll(() => server.listQueries.at(-1)?.needsReplyOnly).toBe('true');

  await page.getByRole('button', { name: 'Filter Pages: Convox Support' }).click();
  await page.getByRole('checkbox', { name: 'Select Convox Sales; 1 unread conversations' }).check();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => server.listQueries.at(-1)?.pageIds).toEqual([]);
  await page.selectOption('#inbox-status-filter', '');
  await page.getByRole('button', { name: 'Needs reply', exact: true }).click();
  await expect(page.getByRole('button', { name: /Sales Customer/ })).toBeVisible();

  await page.getByRole('button', { name: /Synthetic Customer/ }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic Customer' })).toBeVisible();
  await expect(page.getByText('Replying as Convox Support')).toBeVisible();
  const history = page.getByRole('region', { name: 'Conversation message history' });
  await expect(history.getByText('Latest customer question', { exact: true })).toBeVisible();
  await waitForReplyEligibility(page, server);
  await expect(
    page.getByRole('checkbox', { name: /manual, non-promotional support reply/i }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Load older messages' }).click();
  await expect(history.getByText('Earlier customer question', { exact: true })).toBeVisible();

  const reply = 'Thanks for contacting Convox Support.';
  await page.getByLabel('Reply message').fill(reply);
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeEnabled();
  await page.getByRole('button', { name: 'Send reply' }).click();
  await waitForSendStatus(server, 0, 'SENT');
  await expect(page.getByText('Reply sent.', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(history.getByText(reply, { exact: true })).toHaveCount(1);
  expect(server.sends).toHaveLength(1);
  expect(server.sends[0].text).toBe(reply);

  await page.getByRole('button', { name: 'Resolve conversation' }).click();
  await expect.poll(() => server.statusChanges.at(-1)?.status).toBe('RESOLVED');
  await expect(
    page.getByRole('region', { name: 'Selected conversation details and history' })
      .getByText('Resolved', { exact: true }),
  ).toBeVisible();
});

test('supervisor transfers a conversation and the former agent loses thread access', async ({ context }) => {
  const server = createServer();
  await installSyntheticApi(context, server);
  const agentPage = await context.newPage();
  const supervisorPage = await context.newPage();

  await signIn(agentPage);
  await agentPage.goto(`/inbox/${CONVERSATION_ONE_ID}`);
  await expect(agentPage.getByRole('heading', { name: 'Synthetic Customer' })).toBeVisible();

  await signIn(supervisorPage, 'browser-supervisor');
  await expect(supervisorPage.getByRole('button', { name: /Synthetic Customer/ })).toBeVisible();
  await supervisorPage.getByRole('button', { name: /Synthetic Customer/ }).click();
  await expect(supervisorPage.getByRole('heading', { name: 'Synthetic Customer' })).toBeVisible();
  await supervisorPage.getByLabel('Assign conversation to agent').selectOption(SECOND_AGENT_ID);
  await supervisorPage.getByRole('button', { name: 'Assign conversation' }).click();
  await expect.poll(() => server.assignments).toHaveLength(1);
  expect(server.assignments[0]).toEqual({
    conversationId: CONVERSATION_ONE_ID,
    fromAgentId: AGENT_ID,
    toAgentId: SECOND_AGENT_ID,
  });

  await agentPage.reload();
  await expect(agentPage.getByText('You no longer have access to this conversation.')).toBeVisible();
  await expect(agentPage.getByRole('button', { name: 'Back to inbox' })).toBeVisible();
});

test('server reply eligibility shows a reason and disables sending after the reply window expires', async ({ page, context }) => {
  const server = createServer({ expiredReplyWindow: true });
  await installSyntheticApi(context, server);
  await signIn(page);
  await page.goto(`/inbox/${CONVERSATION_ONE_ID}`);

  await waitForReplyEligibility(page, server, false);
  await expect(page.getByText('The Messenger reply window has expired.')).toBeVisible();
  expect(server.sends).toHaveLength(0);
});

test('requires and sends fresh Human Agent confirmation for a failed reply retry', async ({ page, context }) => {
  const server = createServer({
    humanAgentConfirmationRequired: true,
    sendStatuses: ['FAILED', 'SENT'],
  });
  await installSyntheticApi(context, server);
  await signIn(page);
  await page.goto(`/inbox/${CONVERSATION_ONE_ID}`);

  await waitForReplyEligibility(page, server);
  const confirmation = page.getByRole('checkbox', {
    name: /manual, non-promotional support reply/i,
  });
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toBeChecked({ checked: false });

  const reply = 'A manual support reply outside the standard window.';
  await page.getByLabel('Reply message').fill(reply);
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeDisabled();
  await confirmation.check();
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeEnabled();
  await page.getByRole('button', { name: 'Send reply' }).click();

  await waitForSendStatus(server, 0, 'FAILED');
  await expect(confirmation).toBeChecked();
  const lookupsBeforeReload = server.replyEligibilityLookups.filter(
    (conversationId) => conversationId === CONVERSATION_ONE_ID,
  ).length;
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Synthetic Customer' })).toBeVisible();
  await waitForReplyEligibility(page, server, true, lookupsBeforeReload);
  const reloadedConfirmation = page.getByRole('checkbox', {
    name: /manual, non-promotional support reply/i,
  });
  await expect(reloadedConfirmation).toBeChecked({ checked: false });
  await expect(page.getByRole('button', { name: 'Retry' })).toBeDisabled();
  await reloadedConfirmation.check();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeEnabled();
  await page.getByRole('button', { name: 'Retry' }).click();

  await waitForSendStatus(server, 1, 'SENT');
  expect(server.sends.map((send) => send.humanAgentConfirmed)).toEqual([true, true]);
  expect(server.sends.map((send) => send.text)).toEqual([reply, reply]);
});

test('keeps an unsent reply draft after reloading the assigned conversation', async ({ page, context }) => {
  const server = createServer();
  await installSyntheticApi(context, server);
  await signIn(page);
  await page.goto(`/inbox/${CONVERSATION_ONE_ID}`);

  await waitForReplyEligibility(page, server);
  const draft = 'Draft that should remain after a refresh.';
  await page.getByLabel('Reply message').fill(draft);
  const lookupsBeforeReload = server.replyEligibilityLookups.filter(
    (conversationId) => conversationId === CONVERSATION_ONE_ID,
  ).length;
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Synthetic Customer' })).toBeVisible();
  await waitForReplyEligibility(page, server, true, lookupsBeforeReload);
  await expect(page.getByLabel('Reply message')).toHaveValue(draft);
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeEnabled();
  expect(server.sends).toHaveLength(0);
});

test('shows a pending state and keeps Send disabled while Meta delivery is unresolved', async ({ page, context }) => {
  const server = createServer({
    sendStatuses: ['PENDING'],
  });
  await installSyntheticApi(context, server);
  await signIn(page);
  await page.goto(`/inbox/${CONVERSATION_ONE_ID}`);

  await waitForReplyEligibility(page, server);
  const reply = 'A reply that is still being sent.';
  await page.getByLabel('Reply message').fill(reply);
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeEnabled();
  await page.getByRole('button', { name: 'Send reply' }).click();

  await waitForSendStatus(server, 0, 'PENDING');
  await expect(page.getByText('Sending reply…', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeDisabled();
  await expect.poll(() => server.attemptLookups.length).toBeGreaterThan(0);
  expect(server.sends).toHaveLength(1);
  expect(server.sends[0].text).toBe(reply);
});

test('keeps a failed reply draft and retries the same text', async ({ page, context }) => {
  const server = createServer({ sendStatuses: ['FAILED', 'SENT'] });
  await installSyntheticApi(context, server);
  await signIn(page);
  await page.goto(`/inbox/${CONVERSATION_ONE_ID}`);

  await waitForReplyEligibility(page, server);
  const reply = 'Retry this reply after a confirmed failure.';
  const composer = page.getByLabel('Reply message');
  await composer.fill(reply);
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeEnabled();
  await page.getByRole('button', { name: 'Send reply' }).click();

  await waitForSendStatus(server, 0, 'FAILED');
  await expect(page.getByText('Meta rejected the reply.', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(composer).toHaveValue(reply);
  await expect(page.getByRole('button', { name: 'Retry' })).toBeEnabled();
  await page.getByRole('button', { name: 'Retry' }).click();

  await waitForSendStatus(server, 1, 'SENT');
  await expect(page.getByText('Reply sent.', { exact: true })).toBeVisible({ timeout: 15_000 });
  const history = page.getByRole('region', { name: 'Conversation message history' });
  await expect(history.getByText(reply, { exact: true })).toHaveCount(1);
  expect(server.sends.map((send) => send.text)).toEqual([reply, reply]);
});

test('checks an unknown reply status without offering or sending a duplicate', async ({ page, context }) => {
  const server = createServer({
    sendStatuses: ['UNKNOWN'],
    attemptLookupDelayMs: 1500,
    sendResponseDelayMs: 500,
  });
  await installSyntheticApi(context, server);
  await signIn(page);
  await page.goto(`/inbox/${CONVERSATION_ONE_ID}`);

  await waitForReplyEligibility(page, server);
  const reply = 'The outcome of this send is not yet known.';
  const composer = page.getByLabel('Reply message');
  await composer.fill(reply);
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeEnabled();
  await page.getByRole('button', { name: 'Send reply' }).click();

  await waitForSendStatus(server, 0, 'UNKNOWN');
  const requestId = server.sends[0].requestId;
  // The first status lookup starts while the send is still pending, then
  // resolves after the UNKNOWN send response. It must not restore stale state.
  await expect
    .poll(
      () => server.attemptLookupResponses.some(
        (lookup) => lookup.requestId === requestId && lookup.status === 'PENDING',
      ),
      { timeout: 15_000 },
    )
    .toBe(true);
  await expect(
    page.getByText('We couldn\'t confirm whether your reply was sent. Check its status before sending again.', { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(composer).toHaveValue(reply);
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Check status' })).toBeEnabled();
  const lookupsBeforeCheck = server.attemptLookups.length;
  await page.getByRole('button', { name: 'Check status' }).click();
  await expect
    .poll(() => server.attemptLookups.length, { timeout: 15_000 })
    .toBeGreaterThan(lookupsBeforeCheck);

  expect(server.sends).toHaveLength(1);
  expect(server.sends[0].text).toBe(reply);
});
