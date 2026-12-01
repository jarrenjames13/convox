import type {
  ApiErrorCode,
  ApiErrorResponseDto,
  AuthTokenResponseDto,
  AgentListResponseDto,
  AgentInboxPagesResponseDto,
  AssignPageAgentDto,
  AssignConversationDto,
  AssignmentOutcomeResponseDto,
  CompleteOnboardingDto,
  ConversationDetailResponseDto,
  ConversationListResponseDto,
  ConversationMessageListResponseDto,
  ConversationReadMarkerResponseDto,
  ConversationReplyEligibilityResponseDto,
  ConversationMessageAttemptResponseDto,
  CreatePageConfigurationDto,
  CreateAdminDto,
  CreateAdminResponseDto,
  CreateAgentDto,
  CreateAgentResponseDto,
  CreateFirstSuperAdminDto,
  FacebookPageListResponseDto,
  FirstSuperAdminCredentialsResponseDto,
  FacebookLinkStatusResponseDto,
  FacebookOAuthStartResponseDto,
  FacebookSessionTicketDto,
  LoginDto,
  ListConversationMessagesQueryDto,
  ListConversationsQueryDto,
  CreateMessageAttemptDto,
  ChangeConversationStatusDto,
  PageAgentMembershipListResponseDto,
  PageAgentRemovalResultDto,
  PageConnectionCheckResponseDto,
  PageAgentMembershipResultDto,
  PageHistorySyncMode,
  PageHistorySyncRunListResponseDto,
  PageHistorySyncRunResponseDto,
  PageConfigurationListResponseDto,
  PageConfigurationResponseDto,
  WebhookReceiptFailureListResponseDto,
  WebhookReceiptReplayResponseDto,
  SetPageActiveDto,
  SeedStatusResponseDto,
  UpdatePageConfigurationDto,
  UpdateAgentInboxPagesDto,
} from "../types/api";

export type ApiErrorPayload = ApiErrorResponseDto["error"];

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: ApiErrorCode,
    readonly details?: Record<string, unknown> | null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(
  /\/$/,
  "",
);

let accessToken: string | undefined;

export function setAccessToken(token: string | undefined) {
  accessToken = token;
}

export function clearAccessToken() {
  accessToken = undefined;
}

export function getAccessToken() {
  return accessToken;
}

export function apiUrl(path: string) {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  const isFormData =
    typeof FormData !== "undefined" && init.body instanceof FormData;
  if (init.body && !isFormData && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(apiUrl(path), {
    ...init,
    headers,
    credentials: "include",
    cache: init.cache ?? "no-store",
  });

  if (!response.ok) {
    const envelope = (await response
      .json()
      .catch(() => null)) as ApiErrorResponseDto | null;
    const payload = envelope?.error;
    throw new ApiError(
      payload?.message || `The request failed (${response.status}).`,
      response.status,
      payload?.code,
      payload?.details,
    );
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function getSeedStatus() {
  return apiRequest<SeedStatusResponseDto>("/seed/status");
}

export function createFirstSuperAdmin(input: CreateFirstSuperAdminDto) {
  return apiRequest<FirstSuperAdminCredentialsResponseDto>(
    "/seed/super-admin",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function signIn(input: LoginDto) {
  return apiRequest<AuthTokenResponseDto>("/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function refreshAuthSession(refreshToken: string) {
  return apiRequest<AuthTokenResponseDto>("/auth/refresh", {
    method: "POST",
    body: JSON.stringify({ refreshToken }),
  });
}

export function completeOnboarding(input: CompleteOnboardingDto) {
  return apiRequest<AuthTokenResponseDto>("/auth/onboarding", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function startFacebookLogin() {
  return apiRequest<FacebookOAuthStartResponseDto>("/auth/facebook/login", {
    method: "POST",
  });
}

export function startFacebookLink() {
  return apiRequest<FacebookOAuthStartResponseDto>("/auth/facebook/link", {
    method: "POST",
  });
}

export function exchangeFacebookSessionTicket(input: FacebookSessionTicketDto) {
  return apiRequest<AuthTokenResponseDto>("/auth/facebook/session", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getFacebookLinkStatus() {
  return apiRequest<FacebookLinkStatusResponseDto>("/auth/facebook/status");
}

export function unlinkFacebook() {
  return apiRequest<void>("/auth/facebook/link", { method: "DELETE" });
}

export function createAgent(input: CreateAgentDto) {
  return apiRequest<CreateAgentResponseDto>("/agents", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function createAdmin(input: CreateAdminDto) {
  return apiRequest<CreateAdminResponseDto>("/users/admins", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getFacebookPages() {
  return apiRequest<FacebookPageListResponseDto>("/pages");
}

export function getPageConfigurations() {
  return apiRequest<PageConfigurationListResponseDto>("/pages/config");
}

export function createPageConfiguration(input: CreatePageConfigurationDto) {
  return apiRequest<PageConfigurationResponseDto>("/pages", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updatePageConfiguration(
  pageId: string,
  input: UpdatePageConfigurationDto,
) {
  return apiRequest<PageConfigurationResponseDto>(
    `/pages/${encodeURIComponent(pageId)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export function checkPageConnection(pageId: string) {
  return apiRequest<PageConnectionCheckResponseDto>(
    `/pages/${encodeURIComponent(pageId)}/connection-check`,
    { method: "POST" },
  );
}

export function setPageActive(pageId: string, input: SetPageActiveDto) {
  return apiRequest<PageConfigurationResponseDto>(
    `/pages/${encodeURIComponent(pageId)}/active`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export function getPageHistorySyncRuns(pageId: string) {
  return apiRequest<PageHistorySyncRunListResponseDto>(
    `/pages/${encodeURIComponent(pageId)}/sync-runs`,
  );
}

export function requestPageHistorySync(pageId: string, mode: PageHistorySyncMode) {
  return apiRequest<PageHistorySyncRunResponseDto>(
    `/pages/${encodeURIComponent(pageId)}/sync`,
    { method: "POST", body: JSON.stringify({ mode }) },
  );
}

export function replayPageHistorySyncRun(pageId: string, runId: string) {
  return apiRequest<PageHistorySyncRunResponseDto>(
    `/pages/${encodeURIComponent(pageId)}/sync-runs/${encodeURIComponent(runId)}/replay`,
    { method: "POST" },
  );
}

export function getPageWebhookFailures(pageId: string) {
  return apiRequest<WebhookReceiptFailureListResponseDto>(
    `/pages/${encodeURIComponent(pageId)}/webhook-failures`,
  );
}

export function replayPageWebhookFailure(pageId: string, receiptId: string) {
  return apiRequest<WebhookReceiptReplayResponseDto>(
    `/pages/${encodeURIComponent(pageId)}/webhook-failures/${encodeURIComponent(receiptId)}/replay`,
    { method: "POST" },
  );
}

export function getAgents() {
  return apiRequest<AgentListResponseDto>("/agents");
}

export function getMyInboxPages() {
  return apiRequest<AgentInboxPagesResponseDto>("/agents/me/inbox-pages");
}

export function updateMyInboxPages(input: UpdateAgentInboxPagesDto) {
  return apiRequest<AgentInboxPagesResponseDto>("/agents/me/inbox-pages", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function getPageAgentMemberships(pageId: string) {
  return apiRequest<PageAgentMembershipListResponseDto>(
    `/pages/${encodeURIComponent(pageId)}/agents`,
  );
}

export function addPageAgentMembership(
  pageId: string,
  input: AssignPageAgentDto,
) {
  return apiRequest<PageAgentMembershipResultDto>(
    `/pages/${encodeURIComponent(pageId)}/agents`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function removePageAgentMembership(pageId: string, agentId: string) {
  return apiRequest<PageAgentRemovalResultDto>(
    `/pages/${encodeURIComponent(pageId)}/agents/${encodeURIComponent(agentId)}`,
    { method: "DELETE" },
  );
}

export function listConversations(input: ListConversationsQueryDto = {}) {
  const query = new URLSearchParams();
  if (input.status) query.set("status", input.status);
  if (input.assignedAgentId) query.set("assignedAgentId", input.assignedAgentId);
  if (input.pageId) query.set("pageId", input.pageId);
  input.pageIds?.forEach((pageId) => query.append("pageIds", pageId));
  if (input.unreadOnly) query.set("unreadOnly", "true");
  if (input.needsReplyOnly) query.set("needsReplyOnly", "true");
  if (input.overdueOnly) query.set("overdueOnly", "true");
  if (input.search) query.set("search", input.search);
  if (input.page !== undefined) query.set("page", String(input.page));
  if (input.limit !== undefined) query.set("limit", String(input.limit));
  const suffix = query.size ? `?${query.toString()}` : "";
  return apiRequest<ConversationListResponseDto>(`/conversations${suffix}`);
}

export function assignConversation(
  conversationId: string,
  input: AssignConversationDto,
) {
  return apiRequest<AssignmentOutcomeResponseDto>(
    `/conversations/${encodeURIComponent(conversationId)}/assign`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function changeConversationStatus(
  conversationId: string,
  input: ChangeConversationStatusDto,
) {
  return apiRequest<ConversationDetailResponseDto>(
    `/conversations/${encodeURIComponent(conversationId)}/status`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export function getConversation(conversationId: string) {
  return apiRequest<ConversationDetailResponseDto>(
    `/conversations/${encodeURIComponent(conversationId)}`,
  );
}

export function getConversationReplyEligibility(conversationId: string) {
  return apiRequest<ConversationReplyEligibilityResponseDto>(
    `/conversations/${encodeURIComponent(conversationId)}/reply-eligibility`,
  );
}

export function markConversationRead(conversationId: string) {
  return apiRequest<ConversationReadMarkerResponseDto>(
    `/conversations/${encodeURIComponent(conversationId)}/read`,
    { method: "POST" },
  );
}

export function sendConversationMessage(
  conversationId: string,
  input: CreateMessageAttemptDto,
) {
  return apiRequest<ConversationMessageAttemptResponseDto>(
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function getConversationMessageAttempt(
  conversationId: string,
  requestId: string,
) {
  return apiRequest<ConversationMessageAttemptResponseDto>(
    `/conversations/${encodeURIComponent(conversationId)}/message-attempts/${encodeURIComponent(requestId)}`,
  );
}

export function listConversationMessages(
  conversationId: string,
  input: ListConversationMessagesQueryDto = {},
) {
  const query = new URLSearchParams();
  if (input.before) query.set("before", input.before);
  if (input.limit !== undefined) query.set("limit", String(input.limit));
  const suffix = query.size ? `?${query.toString()}` : "";
  return apiRequest<ConversationMessageListResponseDto>(
    `/conversations/${encodeURIComponent(conversationId)}/messages${suffix}`,
  );
}

export function revokeRefreshToken(refreshToken: string) {
  return apiRequest<void>("/auth/logout", {
    method: "POST",
    body: JSON.stringify({ refreshToken }),
  });
}

export function sendConversationMediaMessage(
  conversationId: string,
  input: {
    text: string;
    requestId: string;
    file: File;
    humanAgentConfirmed?: boolean;
  },
) {
  const body = new FormData();
  body.append("requestId", input.requestId);
  body.append("text", input.text);
  if (input.humanAgentConfirmed) {
    body.append("humanAgentConfirmed", "true");
  }
  body.append("file", input.file, input.file.name);
  return apiRequest<ConversationMessageAttemptResponseDto>(
    `/conversations/${encodeURIComponent(conversationId)}/media`,
    { method: "POST", body },
  );
}
