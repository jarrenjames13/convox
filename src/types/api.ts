/**
 * Browser response models aligned with convox_be/docs/api/openapi.json.
 * Keep API DTOs separate from view-only models; refresh these definitions when the
 * backend publishes an updated contract.
 */

export type UUID = string;
export type ISODateTime = string;

export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'AGENT';
export type PresenceStatus = 'ONLINE' | 'BUSY' | 'AWAY' | 'OFFLINE';
export type ConversationStatus =
  | 'UNASSIGNED'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'WAITING_CUSTOMER'
  | 'RESOLVED'
  | 'CLOSED';
export type MessageDirection = 'INBOUND' | 'OUTBOUND';
export type MessageType = 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'FILE' | 'STICKER' | 'OTHER';
export type MessageSenderType = 'CUSTOMER' | 'AGENT' | 'PAGE';
export type AssignmentType = 'ROUND_ROBIN' | 'MANUAL' | 'TRANSFER' | 'AUTO_REASSIGN' | 'REOPEN';

export type ApiErrorCode =
  | 'AGENT_INBOX_PAGE_NOT_ASSIGNED'
  | 'AGENT_NOT_ASSIGNED_TO_PAGE'
  | 'AGENT_NOT_FOUND'
  | 'CONVERSATION_ALREADY_RESOLVED'
  | 'CONVERSATION_NOT_ASSIGNED'
  | 'CONVERSATION_NOT_FOUND'
  | 'EMAIL_ALREADY_EXISTS'
  | 'FACEBOOK_PAGE_NOT_CONFIGURED'
  | 'FACEBOOK_PAGE_NOT_FOUND'
  | 'FACEBOOK_SEND_FAILED'
  | 'FACEBOOK_WEBHOOK_SIGNATURE_INVALID'
  | 'FACEBOOK_WEBHOOK_VERIFICATION_FAILED'
  | 'FORBIDDEN'
  | 'INTERNAL_SERVER_ERROR'
  | 'INVALID_CONVERSATION_STATUS_TRANSITION'
  | 'INVALID_MESSAGE_CURSOR'
  | 'INVALID_META_WEBHOOK_PAYLOAD'
  | 'MESSAGE_REQUEST_ID_REUSED'
  | 'MESSAGE_SEND_ATTEMPT_NOT_FOUND'
  | 'MESSAGING_WINDOW_EXPIRED'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'LOGIN_LOCKED'
  | 'REFRESH_TOKEN_REUSED'
  | 'SERVICE_NOT_READY'
  | 'SERVICE_UNAVAILABLE'
  | 'UNAUTHORIZED'
  | 'UPSTREAM_ERROR'
  | 'USER_NOT_FOUND'
  | 'VALIDATION_ERROR';

export interface LoginDto {
  identifier: string;
  /** Temporary compatibility path; new clients should use identifier. */
  email?: string;
  password: string;
}

export interface RefreshTokenDto {
  refreshToken: string;
}

export interface AuthIdentityResponseDto {
  id: UUID;
  username: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  preferredName: string | null;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
}

export interface AuthTokenResponseDto {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: AuthIdentityResponseDto;
}

export type LoginResponseDto = AuthTokenResponseDto;
export type RefreshTokenResponseDto = AuthTokenResponseDto;
export type AuthSessionResponseDto = AuthTokenResponseDto;

export interface AuthMeResponseDto {
  user: AuthIdentityResponseDto;
}

export interface SeedStatusResponseDto {
  open: boolean;
}

export interface CreateFirstSuperAdminDto {
  setupToken: string;
  username: string;
}

export interface FirstSuperAdminCredentialsResponseDto {
  username: string;
  role: 'SUPER_ADMIN';
  temporaryPassword: string;
}

export interface UpdateOwnProfileDto {
  firstName: string;
  lastName: string;
  preferredName: string;
  email: string;
  currentPassword?: string;
}

export interface ChangeOwnPasswordDto {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface CompleteOnboardingDto {
  firstName: string;
  lastName: string;
  /** Temporary compatibility for older callers. New clients send firstName and lastName. */
  fullName?: string;
  preferredName?: string;
  email: string;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface FacebookOAuthStartResponseDto {
  authorizationUrl: string;
  callbackOrigin: string;
}

export interface FacebookLinkStatusResponseDto {
  linked: boolean;
}

export interface FacebookSessionTicketDto {
  ticket: string;
}

export interface ApiErrorDto {
  code: ApiErrorCode;
  message: string;
  details: Record<string, unknown> | null;
}

export interface ApiErrorResponseDto {
  error: ApiErrorDto;
}

export interface AgentUserSummaryDto {
  id: UUID;
  username: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  preferredName: string | null;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
}

export interface AgentSummaryResponseDto {
  userId: UUID;
  presenceStatus: PresenceStatus;
  acceptingConversations: boolean;
  maxActiveConversations: number;
  lastSeenAt: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  user: AgentUserSummaryDto;
}

export type AgentListResponseDto = AgentSummaryResponseDto[];

export interface CreateAgentDto {
  username: string;
  maxActiveConversations?: number;
}

export interface CreateAgentCredentialsDto {
  username: string;
  temporaryPassword: string;
  signInUrl?: string | null;
}

export interface CreateAgentResponseDto {
  agent: AgentSummaryResponseDto;
  credentials: CreateAgentCredentialsDto;
}

export interface SetPresenceDto {
  presenceStatus: PresenceStatus;
  acceptingConversations: boolean;
}

export interface UpdateAgentDto {
  firstName?: string;
  lastName?: string;
  /** Temporary compatibility for older callers. */
  fullName?: string;
  maxActiveConversations?: number;
}

export interface SetAgentStatusDto {
  isActive: boolean;
}

export interface FacebookPageSummaryResponseDto {
  id: UUID;
  metaPageId: string;
  name: string;
  category: string | null;
  isActive: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type FacebookPageListResponseDto = FacebookPageSummaryResponseDto[];

export type PageConnectionStatus =
  | 'UNCONFIGURED'
  | 'UNCHECKED'
  | 'HEALTHY'
  | 'UNHEALTHY';

/** Page configuration returned only to Super Admin settings. Never includes the Page token. */
export interface PageConfigurationResponseDto extends FacebookPageSummaryResponseDto {
  conversationStartDate: string | null;
  timeZone: string;
  cutoffAt: ISODateTime | null;
  hasCredentials: boolean;
  connectionStatus: PageConnectionStatus;
  lastConnectionCheckAt: ISODateTime | null;
  lastSyncAt: ISODateTime | null;
  backfillPending: boolean;
  humanAgentEnabled: boolean;
}

export type PageConfigurationListResponseDto = PageConfigurationResponseDto[];

export interface PageConnectionCheckResponseDto {
  page: PageConfigurationResponseDto;
  verified: boolean;
  message: string;
}

export interface CreatePageConfigurationDto {
  metaPageId: string;
  name: string;
  category?: string;
  conversationStartDate: string;
  timeZone: string;
  accessToken: string;
  humanAgentEnabled?: boolean;
}

export interface UpdatePageConfigurationDto {
  name?: string;
  category?: string;
  conversationStartDate?: string;
  timeZone?: string;
  accessToken?: string;
  confirmBackfill?: boolean;
  humanAgentEnabled?: boolean;
}

export interface SetPageActiveDto {
  isActive: boolean;
}

export type PageHistorySyncMode = 'INITIAL_BACKFILL' | 'BACKFILL' | 'RECONCILIATION' | 'FULL_HISTORY_VERIFICATION';
export type PageHistorySyncStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'COOLDOWN'
  | 'COMPLETED'
  | 'PARTIAL'
  | 'FAILED';

export interface PageHistorySyncRunResponseDto {
  id: UUID;
  pageId: UUID;
  mode: PageHistorySyncMode;
  status: PageHistorySyncStatus;
  cutoffAtSnapshot: ISODateTime | null;
  pagesScanned: number;
  conversationsScanned: number;
  conversationsImported: number;
  messagesImported: number;
  messagesSkipped: number;
  hasMore: boolean;
  attempts: number;
  lastErrorCode: string | null;
  startedAt: ISODateTime | null;
  completedAt: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type PageHistorySyncRunListResponseDto = PageHistorySyncRunResponseDto[];

export interface WebhookReceiptFailureResponseDto {
  id: UUID;
  /** Provider identifier retained for API replay diagnostics; do not display in UI. */
  metaMessageId: string;
  eventTimestamp: ISODateTime;
  status: 'FAILED';
  attempts: number;
  lastErrorCode: string | null;
  receivedAt: ISODateTime;
}

export type WebhookReceiptFailureListResponseDto = WebhookReceiptFailureResponseDto[];

export interface WebhookReceiptReplayResponseDto {
  status: 'accepted';
  queued: boolean;
}

export interface PageAgentUserResponseDto {
  id: UUID;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  isActive: boolean;
}

export interface CreateAdminDto {
  username: string;
}

export interface AdminCreatedUserDto {
  id: UUID;
  username: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  preferredName: string | null;
  role: 'ADMIN';
  isActive: boolean;
  mustChangePassword: boolean;
}

export interface CreatedAdminCredentialsDto {
  username: string;
  temporaryPassword: string;
  signInUrl?: string | null;
}

export interface CreateAdminResponseDto {
  user: AdminCreatedUserDto;
  credentials: CreatedAdminCredentialsDto;
}

export interface PageAgentProfileResponseDto {
  presenceStatus: PresenceStatus;
  acceptingConversations: boolean;
  maxActiveConversations: number;
  user: PageAgentUserResponseDto;
}

export interface PageAgentMembershipResponseDto {
  pageId: UUID;
  agentId: UUID;
  isEnabled: boolean;
  maxActiveConversations: number | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  agent: PageAgentProfileResponseDto;
}

export type PageAgentMembershipListResponseDto = PageAgentMembershipResponseDto[];

export interface AssignPageAgentDto {
  agentId: UUID;
  maxActiveConversations?: number | null;
}

export interface PageAgentMembershipResultDto {
  pageId: UUID;
  agentId: UUID;
  isEnabled: boolean;
}

export interface PageAgentRemovalResultDto {
  pageId: UUID;
  agentId: UUID;
  removed: true;
}

export interface ConversationContactResponseDto {
  id: UUID;
  displayName: string | null;
  profilePictureUrl: string | null;
}

export interface ConversationPageResponseDto {
  id: UUID;
  name: string;
}

export interface ConversationAgentResponseDto {
  id: UUID;
  fullName: string | null;
  role: UserRole;
}

export interface ConversationMessagePreviewResponseDto {
  replyOrigin?: "automated";
  id: UUID;
  direction: MessageDirection;
  messageType: MessageType;
  isGif?: boolean;
  content: string | null;
  sentAt: ISODateTime;
}

export interface ConversationCoreResponseDto {
  id: UUID;
  pageId: UUID;
  contactId: UUID;
  metaConversationId: string | null;
  assignedAgentId: UUID | null;
  status: ConversationStatus;
  assignedAt: ISODateTime | null;
  openedAt: ISODateTime;
  firstResponseAt: ISODateTime | null;
  lastMessageAt: ISODateTime | null;
  resolvedAt: ISODateTime | null;
  closedAt: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  isUnread?: boolean;
  needsReply?: boolean;
  lastInboundAt?: ISODateTime | null;
  replyDeadlineAt?: ISODateTime | null;
  replyDeadlineState?: string | null;
  isReplyOverdue?: boolean;
  contact: ConversationContactResponseDto;
  page: ConversationPageResponseDto;
  assignedAgent: ConversationAgentResponseDto | null;
}

export interface ConversationSummaryResponseDto extends ConversationCoreResponseDto {
  replyReviewMessageId?: UUID;
  replyReviewVerdict?: "likely_human" | "unknown";
  messages: ConversationMessagePreviewResponseDto[];
}

export interface ConversationListResponseDto {
  tabCounts?: { unread: number; needsReply: number; overdue?: number };
  unverifiedReplyTotal?: number;
  items: ConversationSummaryResponseDto[];
  total: number;
  page: number;
  limit: number;
}

export interface ListConversationsQueryDto {
  status?: ConversationStatus;
  assignedAgentId?: UUID;
  pageId?: UUID;
  pageIds?: UUID[];
  unreadOnly?: boolean;
  needsReplyOnly?: boolean;
  unverifiedPageRepliesOnly?: boolean;
  overdueOnly?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}

export interface ListConversationMessagesQueryDto {
  before?: UUID;
  limit?: number;
}

export interface ConversationMessageResponseDto {
  replyOrigin?: "customer" | "human" | "automated" | "system" | "unverified" | "unknown" | "likely_human";
  replyClassification?: {
    classificationSource: "rule" | "agent";
    classificationReasons: string[];
    classifiedAt: string;
    classifiedByAgentId?: string;
    classifiedByName?: string;
  };
  echoDiagnostics?: { isEcho: boolean; appId: string | null };
  id: UUID;
  conversationId: UUID;
  direction: MessageDirection;
  senderType: MessageSenderType;
  senderId: UUID | null;
  senderName?: string;
  messageType: MessageType;
  content: string | null;
  metadata: Record<string, unknown> | null;
  sentAt: ISODateTime;
  deliveredAt: ISODateTime | null;
  readAt: ISODateTime | null;
  createdAt: ISODateTime;
}

export interface ConversationMessageListResponseDto {
  items: ConversationMessageResponseDto[];
  nextCursor: UUID | null;
}

export interface ConversationAssignmentAgentResponseDto {
  id: UUID;
  fullName: string | null;
}

export interface ConversationAssignmentResponseDto {
  id: UUID;
  conversationId: UUID;
  fromAgentId: UUID | null;
  toAgentId: UUID;
  assignmentType: AssignmentType;
  assignedByUserId: UUID | null;
  reason: string | null;
  createdAt: ISODateTime;
  fromAgent: ConversationAssignmentAgentResponseDto | null;
  toAgent: ConversationAssignmentAgentResponseDto;
  assignedBy: ConversationAssignmentAgentResponseDto | null;
}

export interface ConversationDetailResponseDto extends ConversationCoreResponseDto {
  assignments: ConversationAssignmentResponseDto[];
}

export interface SendMessageDto {
  text: string;
  requestId: string;
  humanAgentConfirmed?: boolean;
}

export type MessageAttemptStatus =
  | "PENDING"
  | "SENT"
  | "FAILED"
  | "UNKNOWN";

export interface ConversationReplyEligibilityResponseDto {
  allowed: boolean;
  reason: string | null;
  expiresAt: ISODateTime | null;
  humanAgentConfirmationRequired: boolean;
}

export interface ConversationMessageAttemptDto {
  id: UUID;
  requestId: string;
  status: MessageAttemptStatus;
  errorCode: string | null;
  message?: unknown;
}

export interface ConversationMessageAttemptResponseDto {
  attempt: ConversationMessageAttemptDto;
}

export interface ConversationReadMarkerResponseDto {
  conversationId: UUID;
  lastReadMessageId: UUID | null;
  lastReadMessageAt: ISODateTime | null;
}

export interface CreateMessageAttemptDto {
  text: string;
  requestId: string;
  humanAgentConfirmed?: boolean;
}

export interface AgentInboxPageDto {
  id: UUID;
  name: string;
  unreadCount: number;
}

export interface AgentInboxPagesResponseDto {
  items: AgentInboxPageDto[];
  selectedPageIds: UUID[];
}

export interface UpdateAgentInboxPagesDto {
  selectedPageIds: UUID[];
}

export interface AssignConversationDto {
  agentId: UUID;
  reason?: string;
}

export interface AssignmentOutcomeResponseDto {
  status: 'assigned' | 'unchanged';
  conversationId: UUID;
  pageId: UUID;
  fromAgentId: UUID | null;
  toAgentId: UUID;
  assignmentType?: AssignmentType;
}

export const CONVERSATION_OUTCOMES = [
  "Enrolled", "Not interested", "No response", "Wrong inquiry", "Handed off", "Other",
] as const;

export interface ChangeConversationStatusDto {
  outcome?: (typeof CONVERSATION_OUTCOMES)[number];
  status: ConversationStatus;
}
