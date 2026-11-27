import type {
  AgentSummaryResponseDto,
  AssignmentOutcomeResponseDto,
  ConversationCoreResponseDto,
  ConversationDetailResponseDto,
  ConversationListResponseDto,
  ConversationMessageListResponseDto,
  ConversationSummaryResponseDto,
  FacebookPageSummaryResponseDto,
  PageAgentMembershipResponseDto,
} from '../types/api';

const timestamps = {
  openedAt: '2026-11-27T01:42:00.000Z',
  updatedAt: '2026-11-27T01:42:00.000Z',
};

const firstConversationCore: ConversationCoreResponseDto = {
  id: '10000000-0000-4000-8000-000000000001',
  pageId: '30000000-0000-4000-8000-000000000001',
  contactId: '20000000-0000-4000-8000-000000000001',
  metaConversationId: 'demo-meta-thread-001',
  assignedAgentId: '40000000-0000-4000-8000-000000000001',
  status: 'IN_PROGRESS',
  assignedAt: '2026-11-27T01:45:00.000Z',
  openedAt: timestamps.openedAt,
  firstResponseAt: null,
  lastMessageAt: timestamps.updatedAt,
  resolvedAt: null,
  closedAt: null,
  createdAt: timestamps.openedAt,
  updatedAt: timestamps.updatedAt,
  contact: {
    id: '20000000-0000-4000-8000-000000000001',
    displayName: 'Sample contact 01',
    profilePictureUrl: null,
  },
  page: {
    id: '30000000-0000-4000-8000-000000000001',
    name: 'Admissions Page',
  },
  assignedAgent: {
    id: '40000000-0000-4000-8000-000000000001',
    fullName: 'Taylor Kim',
    role: 'AGENT',
  },
};

const firstConversation: ConversationSummaryResponseDto = {
  ...firstConversationCore,
  messages: [
    {
      id: '50000000-0000-4000-8000-000000000001',
      direction: 'INBOUND',
      messageType: 'TEXT',
      content: 'Could you share the enrollment schedule?',
      sentAt: timestamps.updatedAt,
    },
  ],
};

const secondConversation: ConversationSummaryResponseDto = {
  ...firstConversation,
  id: '10000000-0000-4000-8000-000000000002',
  pageId: '30000000-0000-4000-8000-000000000002',
  contactId: '20000000-0000-4000-8000-000000000002',
  metaConversationId: 'demo-meta-thread-002',
  status: 'WAITING_CUSTOMER',
  openedAt: '2026-11-27T01:18:00.000Z',
  assignedAt: '2026-11-27T01:19:00.000Z',
  firstResponseAt: '2026-11-27T01:25:00.000Z',
  lastMessageAt: '2026-11-27T01:28:00.000Z',
  createdAt: '2026-11-27T01:18:00.000Z',
  updatedAt: '2026-11-27T01:28:00.000Z',
  contact: {
    id: '20000000-0000-4000-8000-000000000002',
    displayName: 'Sample contact 02',
    profilePictureUrl: null,
  },
  page: {
    id: '30000000-0000-4000-8000-000000000002',
    name: 'Campus Helpdesk',
  },
  messages: [
    {
      id: '50000000-0000-4000-8000-000000000002',
      direction: 'OUTBOUND',
      messageType: 'TEXT',
      content: 'Thank you, I found the form.',
      sentAt: '2026-11-27T01:28:00.000Z',
    },
  ],
};

const thirdConversation: ConversationSummaryResponseDto = {
  ...firstConversation,
  id: '10000000-0000-4000-8000-000000000003',
  contactId: '20000000-0000-4000-8000-000000000003',
  metaConversationId: 'demo-meta-thread-003',
  status: 'ASSIGNED',
  openedAt: '2026-11-27T00:57:00.000Z',
  assignedAt: '2026-11-27T00:58:00.000Z',
  lastMessageAt: '2026-11-27T00:57:00.000Z',
  createdAt: '2026-11-27T00:57:00.000Z',
  updatedAt: '2026-11-27T00:57:00.000Z',
  contact: {
    id: '20000000-0000-4000-8000-000000000003',
    displayName: 'Sample contact 03',
    profilePictureUrl: null,
  },
  messages: [
    {
      id: '50000000-0000-4000-8000-000000000003',
      direction: 'INBOUND',
      messageType: 'TEXT',
      content: 'Hello, are office hours available today?',
      sentAt: '2026-11-27T00:57:00.000Z',
    },
  ],
};

export const conversationListFixture: ConversationListResponseDto = {
  items: [firstConversation, secondConversation, thirdConversation],
  total: 3,
  page: 1,
  limit: 50,
};

export const conversationDetailFixture: ConversationDetailResponseDto = {
  ...firstConversationCore,
  assignments: [],
};

export const conversationMessagesFixture: ConversationMessageListResponseDto = {
  items: [
    {
      id: '50000000-0000-4000-8000-000000000001',
      conversationId: firstConversation.id,
      direction: 'INBOUND',
      senderType: 'CUSTOMER',
      senderId: firstConversation.contactId,
      messageType: 'TEXT',
      content: 'Could you share the enrollment schedule?',
      metadata: null,
      sentAt: timestamps.updatedAt,
      deliveredAt: null,
      readAt: null,
      createdAt: timestamps.updatedAt,
    },
  ],
  nextCursor: null,
};

export const pageListFixture: FacebookPageSummaryResponseDto[] = [
  {
    id: '30000000-0000-4000-8000-000000000001',
    metaPageId: 'demo-meta-page-001',
    name: 'Admissions Page',
    category: 'Central Pages',
    isActive: true,
    createdAt: timestamps.openedAt,
    updatedAt: timestamps.updatedAt,
  },
  {
    id: '30000000-0000-4000-8000-000000000002',
    metaPageId: 'demo-meta-page-002',
    name: 'Campus Helpdesk',
    category: 'Local Campus Pages',
    isActive: true,
    createdAt: timestamps.openedAt,
    updatedAt: timestamps.updatedAt,
  },
];

export const agentListFixture: AgentSummaryResponseDto[] = [
  {
    userId: '40000000-0000-4000-8000-000000000001',
    presenceStatus: 'ONLINE',
    acceptingConversations: true,
    maxActiveConversations: 10,
    lastSeenAt: timestamps.updatedAt,
    createdAt: timestamps.openedAt,
    updatedAt: timestamps.updatedAt,
    user: {
      id: '40000000-0000-4000-8000-000000000001',
      username: 'taylor.kim',
      email: 'taylor@example.invalid',
      firstName: 'Taylor',
      lastName: 'Kim',
      fullName: 'Taylor Kim',
      preferredName: 'Taylor',
      role: 'AGENT',
      isActive: true,
      mustChangePassword: false,
    },
  },
];

export const pageAgentMembershipFixture: PageAgentMembershipResponseDto = {
  pageId: pageListFixture[0].id,
  agentId: agentListFixture[0].userId,
  isEnabled: true,
  maxActiveConversations: null,
  createdAt: timestamps.openedAt,
  updatedAt: timestamps.updatedAt,
  agent: {
    presenceStatus: 'ONLINE',
    acceptingConversations: true,
    maxActiveConversations: 10,
    user: {
      id: '40000000-0000-4000-8000-000000000001',
      email: 'taylor@example.invalid',
      firstName: 'Taylor',
      lastName: 'Kim',
      fullName: 'Taylor Kim',
      isActive: true,
    },
  },
};

export const assignmentResultFixture: AssignmentOutcomeResponseDto = {
  status: 'assigned',
  conversationId: firstConversation.id,
  pageId: firstConversation.pageId,
  fromAgentId: null,
  toAgentId: '40000000-0000-4000-8000-000000000001',
  assignmentType: 'ROUND_ROBIN',
};
