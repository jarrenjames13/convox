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

function message({ id, conversationId, content, direction, senderType, senderId, senderName, sentAt }) {
  return {
    id,
    conversationId,
    direction,
    senderType,
    senderId,
    senderName,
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
  const pageOptions = pages.map((page) => ({ ...page }));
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
      return { status: 200, body: pageOptions };
    }
    if (method === 'GET' && path === '/agents/me/presence') {
      return { status: 200, body: { userId: user.id, presenceStatus: 'ONLINE', acceptingConversations: true } };
    }
    if (method === 'GET' && path === '/agents/me/inbox-pages') {
      const selected = selectedPageIds.get(user.id) ?? [];
      return {
        status: 200,
        body: {
          items: pageOptions.filter((page) => page.isActive)
            .map((page) => ({ id: page.id, name: page.name, unreadCount: 1 })),
          selectedPageIds: selected.filter((id) => pageOptions.some((page) => page.id === id && page.isActive)),
        },
      };
    }
    if (method === 'PUT' && path === '/agents/me/inbox-pages') {
      const selected = Array.isArray(body.selectedPageIds) ? body.selectedPageIds : [];
      selectedPageIds.set(user.id, selected);
      return {
        status: 200,
        body: {
          items: pageOptions.filter((page) => page.isActive)
            .map((page) => ({ id: page.id, name: page.name, unreadCount: 1 })),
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
            senderType: 'AGENT',
            senderId: user.id,
            senderName: user.fullName,
            sentAt: '2026-11-28T03:00:00.000Z',
          });
          record.messages.push(sentReply);
          record.needsReply = false;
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
        statusChanges.push({ conversationId: record.id, status: body.status, outcome: body.outcome });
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
    pageOptions,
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
      headers: response.headers,
      body: response.body === null ? '' : JSON.stringify(response.body),
    });
  });
  await context.route('**/socket.io/**', (route) => route.abort());
}

async function signIn(page, username = 'browser-agent') {
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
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

test('an empty Inbox updates when a new message arrives with no thread open', async ({ page, context }) => {
  const server = createServer();
  const { handle } = server;
  let showConversations = false;
  server.handle = async (request) => {
    const response = await handle(request);
    if (new URL(request.url()).pathname === '/api/v1/conversations' && !showConversations) {
      return { ...response, body: { ...response.body, items: [], total: 0 } };
    }
    return response;
  };
  await installSyntheticApi(context, server);

  const incoming = Promise.withResolvers();
  const finish = Promise.withResolvers();
  let pollCount = 0;
  await context.route('**/socket.io/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    let body;
    if (request.method() === 'POST') {
      body = 'ok';
    } else if (!url.searchParams.has('sid')) {
      body = '0{"sid":"inbox-engine","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}';
    } else if (++pollCount === 1) {
      body = '40/realtime,{"sid":"inbox-socket"}';
    } else if (pollCount === 2) {
      body = await incoming.promise;
    } else {
      await finish.promise;
      body = '1';
    }
    await route.fulfill({ contentType: 'text/plain', body });
  });

  try {
    await signIn(page);
    await expect(page).toHaveURL(/\/inbox$/);
    await expect(page.getByText(/No (assigned conversations|conversations match)/)).toBeVisible();
    await expect.poll(() => pollCount).toBe(2);
    await expect.poll(() => server.listQueries.length).toBeGreaterThan(1);

    showConversations = true;
    incoming.resolve(`42/realtime,${JSON.stringify(['message.received', {
      conversationId: CONVERSATION_ONE_ID,
      assignedAgentId: AGENT_ID,
    }])}`);

    await expect(page.getByRole('button', { name: /Synthetic Customer/ })).toBeVisible();
    await expect(page).toHaveURL(/\/inbox$/);
  } finally {
    incoming.resolve('1');
    finish.resolve();
  }
});

test('agent filters assigned work, pages history, replies once, and resolves the conversation', async ({ page, context }) => {
  const server = createServer();
  await installSyntheticApi(context, server);
  await signIn(page);

  await expect(page.getByRole('button', { name: /Synthetic Customer/ })).toBeVisible();
  const statusFilter = page.getByRole('combobox', { name: 'Status' });
  await statusFilter.press('Enter');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => server.listQueries.at(-1)?.status).toBe('ASSIGNED');
  await expect(statusFilter).toBeFocused();
  await page.getByRole('button', { name: 'Needs reply', exact: true }).click();
  await expect.poll(() => server.listQueries.at(-1)?.needsReplyOnly).toBe('true');
  await page.getByRole('button', { name: 'Unread', exact: true }).click();
  await expect.poll(() => server.listQueries.at(-1)).toMatchObject({ unreadOnly: 'true' });
  expect(server.listQueries.at(-1)?.needsReplyOnly).toBeUndefined();

  await page.getByRole('button', { name: 'Filter Pages: Convox Support' }).click();
  await page.getByRole('checkbox', { name: 'Select Convox Sales; 1 unread conversations' }).check();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => server.listQueries.at(-1)?.pageIds).toEqual([]);
  await statusFilter.click();
  await page.getByRole('option', { name: 'All statuses', exact: true }).click();
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(page.getByRole('button', { name: /Sales Customer/ })).toBeVisible();

  await page.getByRole('button', { name: /Synthetic Customer/ }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic Customer' })).toBeVisible();
  await expect(page.getByText('via Convox Support')).toBeVisible();
  const history = page.getByRole('region', { name: 'Conversation message history' });
  await expect(history.getByText('Latest customer question', { exact: true })).toBeVisible();
  await waitForReplyEligibility(page, server);
  await expect(
    page.getByRole('checkbox', { name: /manual, non-promotional support reply/i }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Load older messages' }).click();
  await expect(history.getByText('Earlier customer question', { exact: true })).toBeVisible();

  const draft = page.getByLabel('Reply message');
  await draft.fill('Thanks for contacting Convox Support.');
  await draft.press('Shift+Enter');
  await draft.pressSequentially('How can we help?');
  const reply = 'Thanks for contacting Convox Support.\nHow can we help?';
  await expect(draft).toHaveValue(reply);
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeEnabled();
  await draft.press('Enter');
  await waitForSendStatus(server, 0, 'SENT');
  await expect(page.getByText('Reply sent.', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(history.getByText(reply, { exact: true })).toHaveCount(1);
  await expect(history.locator(".inbox-message").filter({ hasText: reply }).getByText("Sent by Browser Agent", { exact: true })).toBeVisible();
  expect(server.sends).toHaveLength(1);
  expect(server.sends[0].text).toBe(reply);

  await expect(
    page.getByRole('region', { name: 'Selected conversation details and history' })
      .getByText('Needs reply', { exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Resolve', exact: true }).click();
  await expect.poll(() => server.statusChanges.at(-1)?.status).toBe('RESOLVED');
  await expect(
    page.getByRole('region', { name: 'Selected conversation details and history' })
      .getByText('Resolved', { exact: true }),
  ).toBeVisible();
});

test('requires a resolution outcome and confirms supervisor close before reopening', async ({ page, context }) => {
  const server = createServer();
  await installSyntheticApi(context, server);
  await signIn(page, 'browser-supervisor');
  await page.goto(`/inbox/${CONVERSATION_ONE_ID}`);

  await page.getByRole('button', { name: 'Resolve', exact: true }).click();
  const resolve = page.getByRole('dialog', { name: 'Resolve this inquiry?' });
  await expect(resolve.getByRole('button', { name: 'Resolve inquiry' })).toBeDisabled();
  await resolve.getByRole('radio', { name: 'No response' }).check();
  await resolve.getByRole('button', { name: 'Resolve inquiry' }).click();
  await expect.poll(() => server.statusChanges.at(-1)).toMatchObject({
    status: 'RESOLVED',
    outcome: 'No response',
  });

  const close = page.getByRole('button', { name: 'Close conversation', exact: true });
  await close.click();
  const confirmation = page.getByRole('dialog', { name: 'Close this conversation?' });
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  expect(server.statusChanges).toHaveLength(1);
  await close.click();
  await confirmation.getByRole('button', { name: 'Close conversation' }).click();
  await expect.poll(() => server.statusChanges.at(-1)?.status).toBe('CLOSED');

  await page.getByRole('button', { name: 'Reopen', exact: true }).click();
  await expect.poll(() => server.statusChanges.at(-1)?.status).toBe('UNASSIGNED');
});

test('confirms a Business Suite reply without sending another message', async ({ page, context }) => {
  const server = createServer();
  const { handle } = server;
  const externalId = '00000000-0000-4000-8000-000000000077';
  const detailPath = `/api/v1/conversations/${CONVERSATION_ONE_ID}`;
  let confirmed = false;
  server.handle = async (request) => {
    const path = new URL(request.url()).pathname;
    if (path === `${detailPath}/messages/${externalId}/confirm-human-reply` && request.method() === 'POST') {
      confirmed = true;
      const detail = await handle({ url: () => request.url().split('/messages/')[0], method: () => 'GET', headers: () => request.headers() });
      return { ...detail, body: { ...detail.body, needsReply: false } };
    }
    const response = await handle(request);
    if (path === detailPath && confirmed) return { ...response, body: { ...response.body, needsReply: false } };
    if (path === `${detailPath}/messages` && request.method() === 'GET') {
      const example = response.body.items[0];
      return { ...response, body: { ...response.body, items: [...response.body.items, {
        ...example,
        id: externalId,
        senderType: 'PAGE',
        direction: 'OUTBOUND',
        sentAt: '2026-11-28T04:00:00.000Z',
        content: 'I checked the schedule in Business Suite.',
        replyOrigin: confirmed ? 'human' : 'unknown',
        replyClassification: confirmed
          ? { classificationSource: 'agent', classificationReasons: [], classifiedByName: 'Browser Agent', classifiedAt: '2026-11-28T04:05:00.000Z' }
          : { classificationSource: 'rule', classificationReasons: ['UNFILLED_GREETING_PLACEHOLDER'] },
      }] } };
    }
    return response;
  };
  await installSyntheticApi(context, server);
  await signIn(page);
  await page.goto(`/inbox/${CONVERSATION_ONE_ID}`);
  await expect(page.getByText('Page replied · unverified', { exact: true })).toBeVisible();
  const review = page.getByRole('group', { name: 'Who sent this?' });
  const human = review.getByRole('button', { name: 'Human reply' });
  await expect(review.getByRole('button', { name: 'Automated' })).toBeEnabled();
  await expect(review.getByText('Template · name blank')).toBeVisible();
  await page.getByRole('button', { name: 'Page replied · unverified' }).click();
  await expect(human).toBeFocused();
  await expect(review.getByRole('tooltip', { name: 'Marks the customer as answered and clears Reply overdue.' })).toBeVisible();
  await human.press('h');
  await expect(page.getByText(/Human · confirmed by Browser Agent/)).toBeVisible();
  await expect(page.locator('.inbox-message-reply-evidence').getByRole('button', { name: 'Undo' })).toBeVisible();
  await expect(review).toHaveCount(0);
  await expect(page.getByText('Page replied · unverified', { exact: true })).toHaveCount(0);
  expect(server.sends).toHaveLength(0);
});

test('filters the review queue and marks selected Page replies automated', async ({ page, context }) => {
  const server = createServer();
  const { handle } = server;
  const externalId = '00000000-0000-4000-8000-000000000078';
  const decisions = [];
  const filteredRequests = [];
  server.handle = async (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith("/conversations/reply-review/bulk")) {
      decisions.push(request.postDataJSON());
      return { status: 200, body: { succeeded: request.postDataJSON().targets } };
    }
    const response = await handle(request);
    if (url.pathname.endsWith('/conversations') && url.searchParams.get('unverifiedPageRepliesOnly') === 'true') {
      filteredRequests.push(url.searchParams.get('needsReplyOnly'));
      const item = response.body.items.find((row) => row.id === CONVERSATION_ONE_ID);
      return { ...response, body: {
        ...response.body,
        items: item && !decisions.length ? [{ ...item, replyReviewMessageId: externalId, replyReviewVerdict: 'likely_human' }] : [],
        total: item && !decisions.length ? 1 : 0,
      } };
    }
    if (url.pathname.endsWith('/conversations')) {
      return { ...response, body: { ...response.body, unverifiedReplyTotal: decisions.length ? 0 : 1 } };
    }
    return response;
  };
  await installSyntheticApi(context, server);
  await signIn(page, 'browser-supervisor');
  const chip = page.getByRole('button', { name: /Unverified replies/ });
  await expect(chip).toHaveText('Unverified replies · 1');
  await page.getByRole('button', { name: 'Needs reply', exact: true }).click();
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Needs reply', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/filter=unverified/);
  await expect(page.getByText('Likely human', { exact: true })).toBeVisible();
  expect(filteredRequests).toContain('true');
  await page.getByRole('button', { name: 'Select all 1 in this view' }).click();
  await expect(page.getByRole('checkbox', { name: /Select reply from Synthetic Customer/ })).toBeChecked();
  await page.getByRole('button', { name: 'Mark as automated', exact: true }).click();
  await expect(page.getByText('1 of 1 replies updated.')).toBeVisible();
  await expect(page.getByText('All Page replies verified ✓')).toBeVisible();
  await expect(chip).toHaveText('Unverified replies · 0');
  await chip.click();
  await expect(page.getByRole('button', { name: 'Needs reply', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page).not.toHaveURL(/filter=unverified/);
  expect(decisions).toEqual([{ decision: 'automated', targets: [{ conversationId: CONVERSATION_ONE_ID, messageId: externalId }] }]);
  expect(server.sends).toHaveLength(0);
});

test('renders Messenger webhook images, history videos and document cards', async ({ page, context }) => {
  const server = createServer();
  const { handle } = server;
  const host = 'https://attachments.example.test';
  await context.route(`${host}/**`, (route) => route.fulfill({
    status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160"><rect width="400" height="160" fill="#a22"/></svg>',
  }));
  server.handle = async (request) => {
    const response = await handle(request);
    if (new URL(request.url()).pathname.endsWith('/conversations') && response.body.items?.length >= 2) {
      const [first, second, ...rest] = response.body.items;
      return { ...response, body: { ...response.body, tabCounts: { unread: 1, needsReply: 2, overdue: 0 }, items: [
        { ...first, messages: [{ ...first.messages[0], content: null, messageType: 'STICKER' }] },
        { ...second, messages: [{ ...second.messages[0], content: null, messageType: 'IMAGE' }] },
        { ...first, id: `${first.id}-auto-preview`, contact: { ...first.contact, displayName: 'Automated Preview Customer' }, messages: [{ ...first.messages[0], content: 'Which course would you like?', replyOrigin: 'automated' }] },
        ...rest,
      ] } };
    }
    if (new URL(request.url()).searchParams.has('before')) return response;
    if (!new URL(request.url()).pathname.endsWith('/messages') || !response.body.items?.length) return response;
    const [first, ...remaining] = response.body.items;
    return { ...response, body: { ...response.body, items: [{
      ...first,
      metadata: { attachments: [
        { type: 'image', name: 'Sample screenshot', payload: { url: `${host}/photo.png` } },
        { name: 'Sample recording', video_data: { url: `${host}/video.mp4` } },
        { name: 'Enrollment guide.pdf', file_url: `${host}/guide.pdf` },
        { name: 'Unsafe link', type: 'file', payload: { url: 'javascript:alert(1)' } },
      ] },
    }, {
      ...first, id: `${first.id}-sticker`, content: null, messageType: 'STICKER',
      metadata: { sticker: `${host}/sticker.png`, attachments: { data: [{ image_data: { url: `${host}/duplicate-sticker.png` } }] } },
    }, {
      ...first, id: `${first.id}-emoji`, content: '👍🏽', messageType: 'TEXT', metadata: null,
    }, ...[
      { content: 'Lead stage set to Qualified', metadata: null },
      { content: 'Sample Agent assigned this conversation to Alex Agent.', metadata: null },
      { content: 'Sample Customer replied to an ad.', metadata: null, replyOrigin: 'system' },
      { content: 'Sample Contact replied to a post. ', metadata: null, replyOrigin: 'automated' },
      { content: 'Ginawa ng Facebook ang chat na ito dahil nag-comment si Sample Customer sa iyong post.', metadata: { tags: { data: [{ name: 'source:pages:private_reply' }] } }, replyOrigin: 'system', direction: 'INBOUND', senderType: 'CUSTOMER' },
      { content: 'Your conversation was updated.', metadata: { tags: { data: [{ name: 'admin_text' }] } } },
    ].map((note, index) => ({
      ...first, id: `${first.id}-note-${index}`, direction: 'OUTBOUND', senderType: 'PAGE', ...note,
    })), {
      ...first, id: `${first.id}-customer-quote`, content: 'Lead stage set to Qualified',
      direction: 'INBOUND', senderType: 'CUSTOMER', metadata: null,
    }, {
      ...first, id: `${first.id}-automated`, direction: 'OUTBOUND', senderType: 'PAGE',
      content: 'Which course would you like to pursue?', metadata: null, replyOrigin: 'automated',
      replyClassification: { classificationSource: 'rule', classificationReasons: ['PRECEDES_FIRST_INBOUND'] },
    }, ...remaining] } };
  };

  await installSyntheticApi(context, server);
  await signIn(page, 'browser-supervisor');
  await expect(page.getByRole('button', { name: 'Needs reply', exact: true })).toHaveAccessibleDescription('2 conversations');
  await expect(page.getByText('Auto: Which course would you like?', { exact: true })).toBeVisible();
  await expect(page.getByText('Sent a sticker', { exact: true })).toBeVisible();
  await expect(page.getByText('Sent a photo', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Synthetic Customer/ }).click();
  const thread = page.getByRole('region', { name: 'Conversation message history' });
  await expect(thread.locator('.inbox-message-day').first()).toBeVisible();
  await expect(page.locator('.inbox-thread-header').getByRole('combobox', { name: 'Assign conversation to agent' })).toBeVisible();

  await expect(thread.getByRole('img', { name: 'Sample screenshot' })).toHaveAttribute('src', `${host}/photo.png`);
  const notes = thread.locator('.inbox-system-note');
  await expect(notes).toHaveCount(6);
  await expect(notes.getByText('Sample Contact replied to a post', { exact: true })).toBeVisible();
  await expect(notes.getByText('Sample Customer replied to an ad', { exact: true })).toBeVisible();
  await expect(notes.getByText(/Ginawa ng Facebook ang chat na ito/)).toBeVisible();
  await expect(notes.getByText('Lead stage set to Qualified')).toBeVisible();
  await expect(notes.getByText('Sample Agent assigned this conversation to Alex Agent', { exact: true })).toBeVisible();
  await expect(thread.locator('.inbox-message-bubble').getByText('Lead stage set to Qualified')).toBeVisible();
  const explanation = thread.locator('.inbox-automation-reason');
  await expect(explanation).toHaveAccessibleDescription(
    'Sent before or at the same time as the customer’s first message.',
  );
  await explanation.hover();
  await expect(thread.getByRole('tooltip')).toBeVisible();
  const override = thread.getByRole('button', { name: 'Not automated?' });
  await expect(override).toHaveCSS('min-height', '24px');
  await override.focus();
  await expect(override).toBeFocused();
  const sticker = thread.locator('.message-sticker');
  await expect(sticker).toHaveCount(1);
  await expect(sticker).toHaveAttribute('src', `${host}/sticker.png`);
  await expect(thread.locator('.inbox-message-bubble img')).toHaveCount(0);
  await expect(thread.locator('.inbox-standalone-emoji')).toHaveText('👍🏽');

  await expect(thread.locator('video[controls]')).toHaveAttribute('src', `${host}/video.mp4`);
  await expect(thread.getByRole('link', { name: 'Enrollment guide.pdf' })).toHaveAttribute('href', `${host}/guide.pdf`);
  await expect(thread.getByRole('link', { name: 'Unsafe link' })).toHaveCount(0);
  const inboxUrl = page.url();
  const expandImage = thread.getByRole('button', { name: 'Expand Sample screenshot' });
  await expandImage.click();
  const imageViewer = page.getByRole('dialog', { name: 'Sample screenshot' });
  await expect(imageViewer.getByRole('img')).toHaveAttribute('src', `${host}/photo.png`);
  await expect(imageViewer).toBeFocused();
  expect(await imageViewer.evaluate((dialog) => dialog.parentElement === document.body)).toBe(true);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await page.keyboard.press('Shift+Tab');
  await expect(imageViewer.getByRole('button', { name: 'View Sample recording (2)' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(imageViewer.getByRole('button', { name: 'Download media' })).toBeFocused();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (url) => { document.body.dataset.sharedMedia = url; } },
    });
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') document.body.dataset.escaped = 'true';
    });
  });
  await imageViewer.getByRole('button', { name: 'Share media' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-shared-media', `${host}/photo.png`);
  await expect(imageViewer.getByText('1 / 2')).toBeVisible();
  const image = imageViewer.getByRole('img', { name: 'Sample screenshot' });
  await expect.poll(async () => (await image.boundingBox()).width).toBeGreaterThan(400);
  const fitted = await image.boundingBox();
  await expect(imageViewer.getByRole('button', { name: 'Fit to screen' })).toHaveAttribute('aria-pressed', 'true');
  await imageViewer.getByRole('button', { name: 'Actual size (100%)' }).click();
  await expect.poll(async () => Math.round((await image.boundingBox()).width)).toBe(400);
  await page.keyboard.press('+');
  await expect.poll(async () => Math.round((await image.boundingBox()).width)).toBe(600);
  await page.keyboard.press('-');
  await expect.poll(async () => Math.round((await image.boundingBox()).width)).toBe(400);
  await page.keyboard.press('0');
  await expect.poll(async () => Math.round((await image.boundingBox()).width)).toBe(Math.round(fitted.width));

  await imageViewer.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await image.boundingBox()).width).toBeGreaterThan(fitted.width);
  const stage = imageViewer.locator('.message-media-pan');
  const beforePan = await stage.evaluate((element) => element.scrollLeft);
  const stageBounds = await stage.boundingBox();
  await page.mouse.move(stageBounds.x + stageBounds.width / 2, stageBounds.y + stageBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(stageBounds.x + stageBounds.width / 2 - 60, stageBounds.y + stageBounds.height / 2);
  await page.mouse.up();
  await expect.poll(() => stage.evaluate((element) => element.scrollLeft)).toBeGreaterThan(beforePan);
  await imageViewer.getByRole('button', { name: 'Fit to screen' }).click();
  await expect.poll(async () => Math.round((await image.boundingBox()).width)).toBe(Math.round(fitted.width));

  const close = await imageViewer.getByRole('button', { name: 'Close media viewer' }).boundingBox();
  expect(close.x + close.width).toBeGreaterThan(page.viewportSize().width - 24);
  const download = page.waitForEvent('download');
  await imageViewer.getByRole('button', { name: 'Download media' }).click();
  expect((await download).suggestedFilename()).toBe('photo.png');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('dialog', { name: 'Sample recording' }).locator('video[controls]')).toBeVisible();
  await page.getByRole('button', { name: 'View Sample screenshot (1)' }).click();
  await expect(imageViewer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(expandImage).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
  expect(await page.locator('body').getAttribute('data-escaped')).toBeNull();
  await thread.getByRole('button', { name: 'Expand Sample recording' }).click();
  const videoViewer = page.getByRole('dialog', { name: 'Sample recording' });
  await expect(videoViewer.locator('video[controls]')).toHaveAttribute('src', `${host}/video.mp4`);
  await videoViewer.getByRole('button', { name: 'Close media viewer' }).click();
  await expect(videoViewer).toHaveCount(0);
  await expect(page).toHaveURL(inboxUrl);
  expect(context.pages()).toHaveLength(1);

  await page.setViewportSize({ width: 390, height: 720 });
  await expandImage.click();
  await expect.poll(async () => (await image.boundingBox()).width).toBeGreaterThan(250);
  const touch = await context.newCDPSession(page);
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  const bounds = await image.boundingBox();
  const x = Math.round(bounds.x + bounds.width / 2);
  const y = Math.round(bounds.y + bounds.height / 2);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 30, y, id: 0 }, { x: x + 30, y, id: 1 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 70, y, id: 0 }, { x: x + 70, y, id: 1 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => (await image.boundingBox()).width).toBeGreaterThan(bounds.width);
  await imageViewer.getByRole('button', { name: 'Fit to screen' }).click();
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + 70, y, id: 0 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 70, y, id: 0 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(videoViewer).toBeVisible();
  await expect(videoViewer.getByRole('button', { name: 'Previous media', includeHidden: true })).toBeHidden();
  await videoViewer.getByRole('button', { name: 'View Sample screenshot (1)' }).click();
  await expect(imageViewer).toBeVisible();
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await touch.detach();
  const mobileStage = await stage.boundingBox();
  await page.mouse.click(mobileStage.x + 3, mobileStage.y + 3);
  await expect(imageViewer).toHaveCount(0);
  await expect(page.getByLabel('Attach media')).toHaveAttribute('accept', /\.pdf,\.docx/);
});

test('a crowded Inbox keeps the sidebar, conversation list, and composer within the viewport', async ({ page, context }) => {
  const server = createServer();
  const { handle } = server;
  server.handle = async (request) => {
    const response = await handle(request);
    if (new URL(request.url()).pathname !== '/api/v1/conversations' || response.status !== 200) {
      return response;
    }
    const items = response.body.items;
    if (!items.length) return response;
    const extra = Array.from({ length: 28 }, (_, index) => ({
      ...items[0],
      id: `extra-conversation-${index}`,
      contact: { ...items[0].contact, displayName: `Additional customer ${index} ${'LongName'.repeat(20)}` },
    }));
    return { ...response, body: { ...response.body, items: [...items, ...extra], total: items.length + extra.length } };
  };
  await installSyntheticApi(context, server);
  await page.setViewportSize({ width: 900, height: 650 });
  await signIn(page, 'browser-supervisor');
  await page.getByRole('button', { name: /Synthetic Customer/ }).click();
  await expect(page.getByLabel('Reply message')).toBeVisible();

  const conversationList = page.locator('.inbox-list-scroll');
  const thumb = conversationList.locator('.scroll-area__thumb');
  await expect(thumb).toBeVisible();
  const thumbBounds = await thumb.boundingBox();
  const thumbX = thumbBounds.x + thumbBounds.width / 2;
  const thumbY = thumbBounds.y + thumbBounds.height / 2;
  await page.mouse.move(thumbX, thumbY);
  await page.mouse.down();
  await page.mouse.move(thumbX, thumbY + 50);
  await page.mouse.up();
  const listViewport = conversationList.locator('[data-radix-scroll-area-viewport]');
  await expect.poll(() => listViewport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

  for (const viewport of [{ width: 900, height: 650 }, { width: 1440, height: 900 }, { width: 320, height: 650 }]) {
    await page.setViewportSize(viewport);
    const bounds = await page.locator('.inbox-layout').evaluate((layout) => {
      const pane = layout.getBoundingClientRect();
      const composer = layout.querySelector('.reply-composer').getBoundingClientRect();
      const sidebar = document.querySelector('.sidebar').getBoundingClientRect();
      const list = layout.querySelector('.inbox-list-scroll [data-radix-scroll-area-viewport]');
      return {
        pageWidth: document.documentElement.scrollWidth,
        pageHeight: document.documentElement.scrollHeight,
        sidebarBottom: Math.ceil(sidebar.bottom),
        workspaceRight: Math.ceil(pane.right),
        workspaceBottom: Math.ceil(pane.bottom),
        composerRight: Math.ceil(composer.right),
        composerBottom: Math.ceil(composer.bottom),
        listScrolls: list.scrollHeight > list.clientHeight,
      };
    });
    expect(bounds, JSON.stringify(bounds)).toMatchObject({
      pageWidth: viewport.width,
      pageHeight: viewport.height,
    });
    expect(bounds.workspaceRight).toBeLessThanOrEqual(viewport.width);
    expect(bounds.workspaceBottom).toBeLessThanOrEqual(viewport.height);
    expect(bounds.composerRight).toBeLessThanOrEqual(bounds.workspaceRight);
    expect(bounds.composerBottom).toBeLessThanOrEqual(bounds.workspaceBottom);
    if (viewport.width > 760) {
      expect(bounds.sidebarBottom).toBe(viewport.height);
      expect(bounds.listScrolls).toBe(true);
    }
  }
});

test('only active Pages are available and refreshing clears a deactivated Page filter', async ({ page, context }) => {
  const server = createServer();
  server.pageOptions.push({ ...server.pageOptions[1], id: 'inactive-page', name: 'Inactive Page', isActive: false });
  server.pageOptions.push(...Array.from({ length: 12 }, (_, index) => ({
    ...server.pageOptions[1],
    id: `additional-page-${index}`,
    name: `Additional Page ${index + 1}`,
  })));
  await installSyntheticApi(context, server);
  await signIn(page, 'browser-supervisor');

  const pageFilter = page.getByRole('combobox', { name: 'Facebook Page' });
  await pageFilter.click();
  const options = page.getByRole('listbox');
  await expect(options.getByRole('option', { name: 'Convox Support' })).toBeVisible();
  await expect(options.getByRole('option', { name: 'Inactive Page' })).toHaveCount(0);
  await expect(options.locator('.scroll-area__thumb')).toBeVisible();
  await page.keyboard.press('End');
  const lastOption = options.getByRole('option', { name: 'Additional Page 12' });
  await expect(lastOption).toBeFocused();
  await expect(lastOption).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(pageFilter).toBeFocused();
  await pageFilter.click();
  await options.getByRole('option', { name: 'Convox Sales' }).click();
  await expect.poll(() => server.listQueries.at(-1)?.pageId).toBe(PAGE_TWO_ID);

  server.pageOptions[1].isActive = false;
  await page.getByRole('button', { name: 'Refresh inbox' }).click();
  await expect(pageFilter).toHaveText('All active Pages');
  await expect.poll(() => server.listQueries.at(-1)?.pageId).toBeUndefined();
  await pageFilter.click();
  await expect(options.getByRole('option', { name: 'Convox Sales' })).toHaveCount(0);
});

test('a phone shows a compact conversation list and a full-height thread with a fixed composer', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const server = createServer();
  await installSyntheticApi(context, server);
  await signIn(page);

  const row = page.getByRole('button', { name: /Synthetic Customer/ });
  await expect(row).toBeVisible();
  const contact = await row.getByText('Synthetic Customer', { exact: true }).boundingBox();
  const time = await row.locator('time').boundingBox();
  expect(Math.abs(contact.y - time.y)).toBeLessThan(5);
  expect((await row.boundingBox()).height).toBeLessThan(75);
  await row.click();
  const thread = page.getByRole('region', { name: 'Selected conversation details and history' });
  await expect(thread.getByRole('heading', { name: 'Synthetic Customer' })).toBeVisible();
  await expect(thread.getByRole('button', { name: 'Resolve' })).toBeVisible();
  await expect(thread.getByRole('button', { name: 'Refresh conversation' })).toBeVisible();
  await expect(page.locator('.topbar')).toBeHidden();
  await expect(page.getByRole('button', { name: /Synthetic Customer/ })).toBeHidden();
  const history = thread.getByRole('region', { name: 'Conversation message history' });
  await expect(history.getByText('Latest customer question')).toBeVisible();
  const send = thread.getByRole('button', { name: 'Send reply' });
  const inputBox = await thread.getByLabel('Reply message').boundingBox();
  const sendBox = await send.boundingBox();
  expect(inputBox.y).toBe(sendBox.y);
  expect(sendBox.x + sendBox.width).toBeLessThanOrEqual(375);
  expect(sendBox.y + sendBox.height).toBeGreaterThan(630);
  expect(sendBox.y + sendBox.height).toBeLessThanOrEqual(667);
  await history.evaluate((element) => { element.scrollTop = 0; });
  expect((await send.boundingBox()).y).toBe(sendBox.y);

  await thread.getByLabel('Reply message').evaluate((textarea) => {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File(['synthetic image'], 'pasted.png', { type: 'image/png' }));
    textarea.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  });
  await expect(thread.getByText(/pasted\.png/)).toBeVisible();
  await thread.getByRole('button', { name: 'Remove attachment' }).click();
  await thread.locator('.reply-composer').evaluate((composer) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['synthetic image'], 'dropped.png', { type: 'image/png' }));
    composer.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
  });
  await expect(thread.getByText(/dropped\.png/)).toBeVisible();

  await thread.getByRole('button', { name: 'Back to conversations' }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(page.getByRole('button', { name: /Synthetic Customer/ })).toBeVisible();
});

test('expands the mobile draft and keeps attachment and saved reply tools accessible', async ({ page, context }) => {
  await page.setViewportSize({ width: 400, height: 740 });
  const server = createServer();
  await installSyntheticApi(context, server);
  await signIn(page);
  await page.getByRole('button', { name: /Synthetic Customer/ }).click();

  const textbox = page.getByLabel('Reply message');
  const attach = page.getByRole('button', { name: 'Attach a file', exact: true });
  const tools = page.getByRole('button', { name: 'Message tools', exact: true });
  await expect(attach).toBeVisible();
  const empty = await textbox.boundingBox();

  await textbox.fill('First line.\nSecond line.\nThird line.');
  await expect(attach).toBeHidden();
  await expect(tools).toBeVisible();
  await expect.poll(async () => (await textbox.boundingBox()).width).toBeGreaterThan(empty.width + 25);
  await expect.poll(async () => (await textbox.boundingBox()).height).toBeGreaterThan(empty.height + 15);
  await expect(page.getByRole('button', { name: 'Choose emoji' })).toBeVisible();

  await tools.click();
  const popup = page.getByRole('group', { name: 'Message tools' });
  await expect(popup.getByRole('button', { name: 'Attach media' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
  await expect(tools).toBeFocused();

  const draftBeforeQuickReplies = await textbox.boundingBox();
  await tools.click();
  await popup.getByRole('button', { name: 'Quick replies' }).click();
  const quickReplies = page.getByRole('dialog', { name: 'Saved quick replies' });
  await expect(quickReplies).toBeVisible();
  const panel = await quickReplies.boundingBox();
  const draftWithQuickReplies = await textbox.boundingBox();
  expect(panel.y + panel.height).toBeLessThan(draftWithQuickReplies.y);
  expect(draftWithQuickReplies.width).toBeCloseTo(draftBeforeQuickReplies.width, 0);
  expect(draftWithQuickReplies.height).toBeCloseTo(draftBeforeQuickReplies.height, 0);
  await page.keyboard.press('Escape');
  await expect(textbox).toBeFocused();
  await tools.click();
  const chooser = page.waitForEvent('filechooser');
  await popup.getByRole('button', { name: 'Attach media' }).click();
  await (await chooser).setFiles({ name: 'sample.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
  await expect(page.getByText(/sample\.pdf/)).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await textbox.fill('');
  const composerRow = page.locator(".reply-composer__row");
  const desktopDraft = await textbox.boundingBox();
  const desktopRow = await composerRow.boundingBox();
  await page.getByRole('button', { name: 'Insert a saved reply' }).click();
  await expect(quickReplies).toBeVisible();
  const desktopPanel = await quickReplies.boundingBox();
  const searchField = await quickReplies.getByRole('searchbox').boundingBox();
  const leftInset = searchField.x - desktopPanel.x;
  const rightInset = desktopPanel.x + desktopPanel.width - searchField.x - searchField.width;
  expect(leftInset).toBeGreaterThan(0);
  expect(rightInset).toBeCloseTo(leftInset, 0);
  const desktopDraftWithPopup = await textbox.boundingBox();
  expect(desktopPanel.y + desktopPanel.height).toBeLessThan(desktopDraftWithPopup.y);
  const desktopRowWithPopup = await composerRow.boundingBox();
  const desktopControlsGrowth =
    (desktopRowWithPopup.width - desktopDraftWithPopup.width) - (desktopRow.width - desktopDraft.width);
  expect(desktopControlsGrowth).toBeLessThan(4);
  expect(server.sends).toHaveLength(0);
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
  await supervisorPage.getByRole('combobox', { name: 'Assign conversation to agent' }).click();
  await supervisorPage.getByRole('option', { name: 'Second Agent', exact: true }).click();
  await supervisorPage.getByRole('button', { name: 'Assign conversation' }).click();
  await expect.poll(() => server.assignments).toHaveLength(1);
  expect(server.assignments[0]).toEqual({
    conversationId: CONVERSATION_ONE_ID,
    fromAgentId: AGENT_ID,
    toAgentId: SECOND_AGENT_ID,
  });

  await expect(agentPage.getByText('Recent manual assignments', { exact: true })).toHaveCount(0);
  await supervisorPage.getByText('Recent manual assignments', { exact: true }).click();
  await expect(supervisorPage.locator('.inbox-assignment-history li')).toContainText(
    /Browser Supervisor reassigned the conversation from Browser Agent to Second Agent/,
  );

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
  await expect(page.getByText(/The Messenger reply window has expired/)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Reply message' })).toBeDisabled();
  await expect(page.getByPlaceholder('24-hour reply window expired')).toBeVisible();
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
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeDisabled();
  await reloadedConfirmation.check();
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Retry', exact: true }).click();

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

test('selects a Facebook emoji without submitting the reply', async ({ page, context }) => {
  const server = createServer({ sendStatuses: ['SENT'] });
  await installSyntheticApi(context, server);
  await signIn(page);
  await page.goto(`/inbox/${CONVERSATION_ONE_ID}`);
  await waitForReplyEligibility(page, server);

  const draft = page.getByLabel('Reply message');
  const picker = page.getByRole('dialog', { name: 'Emoji picker' });
  const choose = page.getByRole('button', { name: 'Choose emoji' });
  const thumbsUp = picker.getByRole('button', { name: '👍', exact: true });
  await draft.fill('Existing draft ');
  await choose.click();
  const list = picker.locator('em-emoji-picker .scroll').first();
  await expect(list).toHaveCSS('scrollbar-width', 'thin');
  const widget = picker.locator('em-emoji-picker');
  await expect(widget).not.toHaveAttribute('data-scrolling', '');
  await list.evaluate((element) => { element.scrollTop = 120; });
  await expect(widget).toHaveAttribute('data-scrolling', '');
  await expect(widget).not.toHaveAttribute('data-scrolling', '');
  const search = picker.getByPlaceholder('Search');
  await search.fill('thumbs up');
  await expect(thumbsUp).toBeVisible();
  await search.focus();
  await page.keyboard.down('Enter');
  await expect(draft).toHaveValue('Existing draft 👍');
  await expect(draft).toBeFocused();
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  expect(server.sends).toHaveLength(0);

  await draft.fill('');
  await page.setViewportSize({ width: 320, height: 568 });
  await choose.click();
  const row = page.locator('.reply-composer__row');
  await expect.poll(async () => {
    const bounds = await picker.boundingBox();
    const composer = await row.boundingBox();
    return bounds && composer && bounds.x >= 0 && bounds.x + bounds.width <= 320 &&
      bounds.y >= 0 && bounds.y + bounds.height <= composer.y;
  }).toBe(true);
  await expect(list).toBeVisible();
  await search.fill('thumbs up');
  await thumbsUp.click();
  await expect(draft).toHaveValue('👍');
  expect(server.sends).toHaveLength(0);
  await page.getByRole('button', { name: 'Send reply' }).click();
  await waitForSendStatus(server, 0, 'SENT');
  expect(server.sends.map((send) => send.text)).toEqual(['👍']);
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
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Retry', exact: true }).click();

  await waitForSendStatus(server, 1, 'SENT');
  await expect(page.getByText('Reply sent.', { exact: true })).toBeVisible({ timeout: 15_000 });
  const history = page.getByRole('region', { name: 'Conversation message history' });
  await expect(history.getByText(reply, { exact: true })).toHaveCount(1);
  expect(server.sends.map((send) => send.text)).toEqual([reply, reply]);
});

test('recovers a missing send attempt by retrying the original request ID', async ({ page, context }) => {
  const server = createServer({ sendStatuses: ['SENT'] });
  const { handle } = server;
  let missingRequestId;
  server.handle = async (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST' && path.endsWith('/messages') && !missingRequestId) {
      missingRequestId = request.postDataJSON().requestId;
      return { status: 502, body: null };
    }
    if (path.endsWith(`/message-attempts/${missingRequestId}`) && !server.sends.length) {
      return {
        status: 404,
        body: { error: { code: 'MESSAGE_SEND_ATTEMPT_NOT_FOUND', message: 'Message send attempt not found.' } },
      };
    }
    return handle(request);
  };
  await installSyntheticApi(context, server);
  await signIn(page);
  await page.goto(`/inbox/${CONVERSATION_ONE_ID}`);
  await waitForReplyEligibility(page, server);

  const composer = page.getByLabel('Reply message');
  const reply = 'Retry this unrecorded reply safely.';
  await composer.fill(reply);
  const send = page.getByRole('button', { name: 'Send reply' });
  await send.click();
  await expect(page.getByText(/server has no record of this send/)).toBeVisible();
  await expect(composer).toHaveValue(reply);
  await expect(send).toBeDisabled();
  expect(server.sends).toHaveLength(0);

  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await waitForSendStatus(server, 0, 'SENT');
  expect(server.sends).toHaveLength(1);
  expect(server.sends[0]).toMatchObject({ requestId: missingRequestId, text: reply });
});

test('pauses inbox requests after a rate limit and resumes after Retry-After', async ({ page, context }) => {
  const server = createServer();
  const { handle } = server;
  let listRequests = 0;
  server.handle = async (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === 'GET' && path.endsWith('/conversations') && ++listRequests === 1) {
      return { status: 429, headers: { 'Retry-After': '3' }, body: null };
    }
    return handle(request);
  };
  await installSyntheticApi(context, server);
  await signIn(page);

  await expect(page.getByText(/Inbox refresh paused/)).toBeVisible();
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  expect(listRequests).toBe(1);
  await expect(page.getByRole('button', { name: /Synthetic Customer/ })).toBeVisible({ timeout: 10_000 });
  expect(listRequests).toBe(2);
});

test('checks an unknown reply status without offering or sending a duplicate', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const server = createServer({
    sendStatuses: ['UNKNOWN'],
    humanAgentConfirmationRequired: true,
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
  const confirmation = page.getByRole('checkbox', { name: /manual, non-promotional support reply/i });
  await confirmation.check();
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
  await expect(confirmation).toHaveCount(0);
  const feedback = page.locator('.reply-composer__feedback');
  await expect(feedback.getByRole('alert')).toBeVisible();
  await expect(feedback.getByRole('button', { name: 'Check status' })).toBeEnabled();
  const lookupsBeforeCheck = server.attemptLookups.length;
  await page.getByRole('button', { name: 'Check status' }).click();
  await expect
    .poll(() => server.attemptLookups.length, { timeout: 15_000 })
    .toBeGreaterThan(lookupsBeforeCheck);

  expect(server.sends).toHaveLength(1);
  expect(server.sends[0].text).toBe(reply);
});

test('loads more conversations and older messages when scrolled', async ({ page, context }) => {
  const server = createServer();
  const { handle } = server;
  const olderCursors = [];
  let originalConversation;
  server.handle = async (request) => {
    const url = new URL(request.url());
    const response = await handle(request);
    if (response.status !== 200 || request.method() !== 'GET') return response;
    if (url.pathname === '/api/v1/conversations' && !url.searchParams.has('unverifiedPageRepliesOnly')) {
      const { items } = response.body;
      const original = originalConversation ??= items.find(({ id }) => id === CONVERSATION_ONE_ID) ?? items[0];
      if (!original) return response;
      const next = response.body.page === 2;
      if (next) await new Promise((resolve) => setTimeout(resolve, 750));
      return { ...response, body: { ...response.body, total: 51, items: next
        ? [{ ...original, id: 'extra-conversation', contact: { ...original.contact, displayName: 'Next page contact' } }]
        : [original, ...Array.from({ length: 49 }, (_, index) => ({
          ...original, id: `filler-${index}`, contact: { ...original.contact, displayName: `Contact ${index}` },
        }))] } };
    }
    if (url.pathname === `/api/v1/conversations/${CONVERSATION_ONE_ID}/messages`) {
      const before = url.searchParams.get('before');
      if (before) {
        olderCursors.push(before);
        return response;
      }
      const [latest] = response.body.items;
      return { ...response, body: { ...response.body, items: [
        latest, ...Array.from({ length: 30 }, (_, index) => ({
          ...latest, id: `filler-${index}`, content: `Recent message ${index}`,
        })),
      ] } };
    }
    return response;
  };
  await installSyntheticApi(context, server);
  await signIn(page);
  const list = page.locator('.inbox-list-scroll > .scroll-area__viewport');
  await expect(page.getByRole('button', { name: /Synthetic Customer/ })).toBeVisible();
  await expect(page.getByText('Next page contact', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Load more conversations' })).toHaveCount(0);
  await list.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  await expect(page.getByText('Loading more conversations…', { exact: true })).toBeAttached();
  await expect(list.locator('.inbox-conversation-skeleton')).toHaveCount(2);
  await expect(page.getByText('Next page contact', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Synthetic Customer/ }).click();
  const history = page.getByRole('region', { name: 'Conversation message history' });
  await expect(history.getByText('Recent message 0', { exact: true })).toBeVisible();
  expect(olderCursors).toEqual([]);
  await history.evaluate((node) => { node.scrollTop = 0; });
  await expect(history.getByText('Earlier customer question', { exact: true })).toBeAttached();
  expect(olderCursors).toEqual([OLDER_MESSAGE_ID]);
  await expect.poll(() => history.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
});
