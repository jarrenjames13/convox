import { getMessageAttachments, type Attachment } from "../lib/message-attachments";
import { MessageBody } from "./message-attachments";
import { Lightbox } from "./lightbox";
import { ScrollArea } from "./ui/scroll-area";
import { Select, SelectItem } from "./ui/select";
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ArrowLeft, Info, Inbox, RefreshCw, Search, X } from "lucide-react";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  ApiError,
  assignConversation,
  bulkReviewExternalReplies,
  changeConversationStatus,
  confirmExternalHumanReply,
  conversationListRetryDelay,
  getConversationMessageAttempt,
  getConversationReplyEligibility,
  getConversation,
  getFacebookPages,
  getMyInboxPages,
  getPageAgentMemberships,
  listConversationMessages,
  listConversations,
  markConversationRead,
  sendConversationMessage,
  sendConversationMediaMessage,
  updateMyInboxPages,
} from "../lib/api";
import { useSession } from "../lib/session-context";
import {
  conversationListFixture,
  pageListFixture,
} from "../mocks/fixtures";
import { CONVERSATION_OUTCOMES } from "../types/api";
import type {
  ChangeConversationStatusDto,
  ConversationDetailResponseDto,
  ConversationMessageListResponseDto,
  ConversationMessageResponseDto,
  ConversationReplyEligibilityResponseDto,
  ConversationStatus,
  ConversationSummaryResponseDto,
  AgentInboxPagesResponseDto,
  FacebookPageListResponseDto,
  PageAgentMembershipListResponseDto,
  MessageAttemptStatus,
} from "../types/api";
import { AgentPagePicker } from "./agent-page-picker";
import { ReplyComposer, type ReplyStatus } from "./reply-composer";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

const PAGE_SIZE = 50;
const MESSAGE_PAGE_SIZE = 50;

const STATUS_LABELS: Record<ConversationStatus | "", string> = {
  "": "All statuses",
  UNASSIGNED: "Unassigned",
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In progress",
  WAITING_CUSTOMER: "Waiting on customer",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

const STATUS_CLASSES: Record<ConversationStatus, string> = {
  UNASSIGNED: "status-pill status-pill--needs-reply",
  ASSIGNED: "status-pill status-pill--needs-reply",
  IN_PROGRESS: "status-pill status-pill--needs-reply",
  WAITING_CUSTOMER: "status-pill status-pill--waiting",
  RESOLVED: "status-pill status-pill--muted",
  CLOSED: "status-pill status-pill--muted",
};

type StoredMessageAttempt = {
  id?: string;
  requestId: string;
  status: MessageAttemptStatus;
  errorCode: string | null;
  statusMessage: string | null;
  submittedText: string;
  draftCleared?: boolean;
  isMedia?: boolean;
  humanAgentConfirmed?: boolean;
  submittedFileName?: string | null;
};

type SendMessageVariables = {
  userId: string;
  conversationId: string;
  storageKey: string;
  requestId: string;
  text: string;
  file: File | null;
  humanAgentConfirmed: boolean;
};

type KeyedValue<T> = { key: string | null; value: T };

type StoredInboxState = {
  draft: string;
  attempt: StoredMessageAttempt | null;
};

function inboxStateStorageKey(userId: string, conversationId: string) {
  return `convox.inbox.state:${encodeURIComponent(userId)}:${encodeURIComponent(conversationId)}`;
}

function readInboxState(key: string): StoredInboxState {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { draft: "", attempt: null };
    const value = JSON.parse(raw) as Partial<StoredInboxState>;
    return {
      draft: typeof value.draft === "string" ? value.draft : "",
      attempt: normalizeStoredAttempt(value.attempt),
    };
  } catch {
    return { draft: "", attempt: null };
  }
}

function writeInboxState(key: string, value: StoredInboxState) {
  try {
    if (value.draft || value.attempt) {
      window.localStorage.setItem(key, JSON.stringify(value));
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Keep the controlled inbox state usable when browser storage is unavailable.
  }
}

function normalizeStoredAttempt(
  value: unknown,
): StoredMessageAttempt | null {
  if (typeof value !== "object" || value === null) return null;
  const attempt = value as Partial<StoredMessageAttempt>;
  const statuses: MessageAttemptStatus[] = [
    "PENDING",
    "SENT",
    "FAILED",
    "UNKNOWN",
  ];
  if (
    typeof attempt.requestId !== "string" ||
    !statuses.includes(attempt.status as MessageAttemptStatus)
  ) {
    return null;
  }
  return {
    ...(typeof attempt.id === "string" ? { id: attempt.id } : {}),
    requestId: attempt.requestId,
    status: attempt.status as MessageAttemptStatus,
    errorCode: typeof attempt.errorCode === "string" ? attempt.errorCode : null,
    statusMessage:
      typeof attempt.statusMessage === "string" ? attempt.statusMessage : null,
    submittedText:
      typeof attempt.submittedText === "string" ? attempt.submittedText : "",
    draftCleared: attempt.draftCleared === true,
    isMedia: attempt.isMedia === true,
    humanAgentConfirmed: attempt.humanAgentConfirmed === true,
    submittedFileName:
      typeof attempt.submittedFileName === "string"
        ? attempt.submittedFileName
        : null,
  };
}

function readDraft(key: string) {
  return readInboxState(key).draft;
}

function writeDraft(key: string, draft: string) {
  const state = readInboxState(key);
  writeInboxState(key, { ...state, draft });
}

function readStoredAttempt(key: string) {
  return normalizeStoredAttempt(readInboxState(key).attempt);
}

function createRequestId() {
  if (typeof crypto === "undefined") {
    throw new Error("Secure random IDs are unavailable in this browser.");
  }
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  if (typeof crypto.getRandomValues !== "function") {
    throw new Error("Secure random IDs are unavailable in this browser.");
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}

function toReplyStatus(status: MessageAttemptStatus | undefined): ReplyStatus {
  switch (status) {
    case "PENDING":
      return "pending";
    case "SENT":
      return "sent";
    case "FAILED":
      return "failed";
    case "UNKNOWN":
      return "unknown";
    default:
      return "idle";
  }
}

function demoAgentInboxPagePreferences(
  selectedPageIds: string[],
): AgentInboxPagesResponseDto {
  return {
    items: pageListFixture.filter((page) => page.isActive).map((page) => ({
      id: page.id,
      name: page.name,
      unreadCount: 0,
    })),
    selectedPageIds,
  };
}

function needsReply(conversation: { needsReply?: boolean; status: ConversationStatus }) {
  return (
    conversation.needsReply ??
    (conversation.status === "ASSIGNED" || conversation.status === "IN_PROGRESS")
  );
}

function formatTime(value: string | null | undefined) {
  if (!value) return "No activity";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unknown time"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

const inboxTimeFormatter = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const inboxDateFormatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const inboxOlderDateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function formatInboxTime(value: string) {
  const date = new Date(value);
  const today = new Date();
  if (Number.isNaN(date.getTime())) return "Unknown time";
  if (date.toDateString() === today.toDateString()) return inboxTimeFormatter.format(date);
  return (date.getFullYear() === today.getFullYear()
    ? inboxDateFormatter
    : inboxOlderDateFormatter
  ).format(date);
}

const messageTimeFormatter = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const messageDayFormatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const messagePastYearFormatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });

function messageDayLabel(timestamp: string) {
  const date = new Date(timestamp);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return "Today";
  return (date.getFullYear() === today.getFullYear() ? messageDayFormatter : messagePastYearFormatter).format(date);
}

function replyWindowLabel(expiresAt: string, lastInboundAt?: string | null) {
  const standardEnds = lastInboundAt ? Date.parse(lastInboundAt) + 24 * 60 * 60 * 1_000 : NaN;
  const expires = Date.parse(expiresAt);
  const now = Date.now();
  const standard = Number.isFinite(standardEnds) && standardEnds > now;
  const end = standard ? Math.min(standardEnds, expires) : expires;
  if (!Number.isFinite(end) || end <= now) return null;
  const minutes = Math.ceil((end - now) / 60_000);
  const remaining = minutes >= 1440 ? `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`
    : minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
  return { text: `${standard ? "Standard reply window" : "Reply window"} · ${remaining} left`, endsAt: new Date(end).toISOString() };
}

function pageColorIndex(id: string) {
  return Array.from(id).reduce((hash, character) => (hash * 31 + character.charCodeAt(0)) % 5, 0);
}

function contactInitials(value: string | null) {
  const name = value?.trim();
  if (!name) return "FB";
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function previewFor(conversation: ConversationSummaryResponseDto) {
  const message = conversation.messages.at(-1);
  if (!message) return "No message preview";
  const prefix = message.replyOrigin === "automated" ? "Auto: " : "";
  if (message.content?.trim()) return prefix + message.content;
  switch (message.messageType) {
    case "IMAGE":
      return prefix + (message.isGif ? "Sent a GIF" : "Sent a photo");
    case "VIDEO":
      return prefix + "Sent a video";
    case "AUDIO":
      return prefix + "Sent an audio message";
    case "FILE":
      return prefix + "Sent a file";
    case "STICKER":
      return prefix + "Sent a sticker";
    default:
      return prefix + "Sent a message";
  }
}

function messageFallback(message: ConversationMessageResponseDto) {
  if (message.content?.trim()) return message.content;
  const attachment = message.metadata?.attachment;
  const fileName =
    typeof attachment === "object" && attachment !== null && "fileName" in attachment &&
    typeof attachment.fileName === "string"
      ? attachment.fileName
      : null;
  const attachmentSuffix = fileName ? ` · ${fileName}` : " · preview unavailable";
  switch (message.messageType) {
    case "IMAGE":
      return `Photo attachment${attachmentSuffix}`;
    case "VIDEO":
      return `Video attachment${attachmentSuffix}`;
    case "AUDIO":
      return `Audio attachment${attachmentSuffix}`;
    case "FILE":
      return `File attachment${attachmentSuffix}`;
    case "STICKER":
      return "Sticker · preview unavailable";
    default:
      return "This message has no text preview.";
  }
}

function ConversationSkeleton({ count, label }: { count: number; label: string }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, index) => (
        <div className="inbox-conversation-skeleton" key={index} aria-hidden="true">
          <span className="inbox-conversation-skeleton__avatar" />
          <span className="inbox-conversation-skeleton__lines"><span /><span /></span>
        </div>
      ))}
    </div>
  );
}

function metaSystemNote(message: ConversationMessageResponseDto): string | null {
  const text = message.content?.trim();
  if (!text) return null;
  if (message.replyOrigin === "system") return text;
  if (message.direction !== "OUTBOUND" || message.senderType !== "PAGE") return null;
  if (/^.+ replied to (?:a|your) post[.!]?$/i.test(text)) return text;
  if (message.replyOrigin) return null;

  const tags = message.metadata?.tags;
  const entries = tags && typeof tags === "object" && "data" in tags ? tags.data : tags;
  const hasAdminTextTag = Array.isArray(entries) && entries.some((entry: unknown) =>
    entry === "admin_text" ||
    (entry !== null && typeof entry === "object" && "name" in entry && entry.name === "admin_text"),
  );
  return hasAdminTextTag ||
    /^lead stage (?:was )?set to .+/i.test(text) ||
    /^(?:.+ assigned this conversation to .+|this chat was assigned to .+)$/i.test(text)
      ? text
      : null;
}

const AUTOMATION_REASON_LABELS: Readonly<Record<string, string>> = {
  AD_EVENT_WITHIN_5S: "Sent within five seconds of a Meta ad reply event.",
  PRECEDES_FIRST_INBOUND: "Sent before or at the same time as the customer’s first message.",
  SUB_3S_REPLY: "Sent within three seconds of a customer message.",
};

function messageSender(message: ConversationMessageResponseDto) {
  switch (message.senderType) {
    case "CUSTOMER":
      return "Customer";
    case "AGENT":
      return message.senderName?.trim() || "Convox user";
    case "PAGE":
      if (message.replyOrigin === "automated") return "Page · Automated";
      if (["unverified", "unknown", "likely_human"].includes(message.replyOrigin ?? "")) return "Page · Unverified";
      return "Page";
  }
}

function errorStatus(error: unknown) {
  return error instanceof ApiError ? error.status : undefined;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

function attemptMessage(message: unknown) {
  return typeof message === "string" && message.trim() ? message : null;
}

function demoConversationPage(
  search: string,
  status: ConversationStatus | "",
  pageId: string,
  pageIds: string[],
  unreadOnly: boolean,
  needsReplyOnly: boolean,
  overdueOnly: boolean,
  page: number,
) {
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const items = conversationListFixture.items
    .map((conversation, index) => ({
      ...conversation,
      isUnread: conversation.isUnread ?? index === 0,
    }))
    .filter((conversation) => {
      if (status && conversation.status !== status) return false;
      if (pageId && conversation.pageId !== pageId) return false;
      if (pageIds.length > 0 && !pageIds.includes(conversation.pageId)) return false;
      if (unreadOnly && !conversation.isUnread) return false;
      if (needsReplyOnly && !needsReply(conversation)) return false;
      if (overdueOnly && !conversation.isReplyOverdue) return false;
      if (
        normalizedSearch &&
        !conversation.contact.displayName?.toLocaleLowerCase().includes(normalizedSearch)
      ) {
        return false;
      }
      return true;
    });
  const start = (page - 1) * PAGE_SIZE;
  return {
    items: items.slice(start, start + PAGE_SIZE),
    total: items.length,
    page,
    limit: PAGE_SIZE,
  };
}

function demoConversationDetail(
  conversationId: string,
): ConversationDetailResponseDto {
  const conversation = conversationListFixture.items.find(
    (item) => item.id === conversationId,
  );
  if (!conversation) {
    throw new ApiError("Conversation not found.", 404, "CONVERSATION_NOT_FOUND");
  }
  return {
    id: conversation.id,
    pageId: conversation.pageId,
    contactId: conversation.contactId,
    metaConversationId: conversation.metaConversationId,
    assignedAgentId: conversation.assignedAgentId,
    status: conversation.status,
    assignedAt: conversation.assignedAt,
    openedAt: conversation.openedAt,
    firstResponseAt: conversation.firstResponseAt,
    lastMessageAt: conversation.lastMessageAt,
    resolvedAt: conversation.resolvedAt,
    closedAt: conversation.closedAt,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    contact: conversation.contact,
    page: conversation.page,
    assignedAgent: conversation.assignedAgent,
    assignments: [],
  };
}

function demoConversationMessages(
  conversationId: string,
): ConversationMessageListResponseDto {
  const conversation = conversationListFixture.items.find(
    (item) => item.id === conversationId,
  );
  if (!conversation) {
    throw new ApiError("Conversation not found.", 404, "CONVERSATION_NOT_FOUND");
  }
  return {
    items: conversation.messages.map((preview) => ({
      id: preview.id,
      conversationId: conversation.id,
      direction: preview.direction,
      senderType: preview.direction === "INBOUND" ? "CUSTOMER" : "PAGE",
      senderId: preview.direction === "INBOUND" ? conversation.contactId : null,
      messageType: preview.messageType,
      content: preview.content,
      metadata: null,
      sentAt: preview.sentAt,
      deliveredAt: null,
      readAt: null,
      createdAt: preview.sentAt,
    })),
    nextCursor: null,
  };
}

export function InboxPreview() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, isDemo, signOut, authSession, demoRoleControls } = useSession();
  const realtimeAccessToken = authSession?.accessToken;
  const queryClient = useQueryClient();
  const canFilterOverdue = user?.role === "ADMIN" || user?.role === "SUPER_ADMIN";
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ConversationStatus | "">("");
  const [selectedSupervisorPageId, setPageId] = useState("");
  const [assignmentSelection, setAssignmentSelection] =
    useState<KeyedValue<string>>({ key: null, value: "" });
  const [threadActionFeedback, setThreadActionFeedback] = useState<{
    conversationId: string;
    kind: "notice" | "error";
    message: string;
  } | null>(null);
  const [category, setCategory] = useState<"all" | "unread" | "needs-reply" | "overdue">("all");
  const unreadOnly = category === "unread";
  const needsReplyOnly = category === "needs-reply";
  const reviewOnly = !isDemo && searchParams.get("filter") === "unverified";
  const [leavingReviewIds, setLeavingReviewIds] = useState<string[]>([]);
  const [reviewSelection, setReviewSelection] = useState<Record<string, string>>({});
  const overdueOnly = canFilterOverdue && category === "overdue";
  const [demoSelectedPageIds, setDemoSelectedPageIds] = useState<string[]>([]);
  const [sendSetupError, setSendSetupError] = useState<string | null>(null);
  const [draftState, setDraftState] = useState<KeyedValue<string>>({
    key: null,
    value: "",
  });
  const [attachmentState, setAttachmentState] =
    useState<KeyedValue<File | null>>({ key: null, value: null });
  const [attemptState, setAttemptState] =
    useState<KeyedValue<StoredMessageAttempt | null>>({
      key: null,
      value: null,
    });
  const [realtimeState, setRealtimeState] = useState<KeyedValue<boolean>>({
    key: null,
    value: false,
  });
  const [mediaViewer, setMediaViewer] = useState<{ threadKey: string; attachment: Attachment } | null>(null);
  const [revokedThreadKey, setRevokedThreadKey] = useState<string | null>(null);
  const conversationViewportRef = useRef<HTMLDivElement>(null);
  const nextConversationPageRef = useRef<HTMLDivElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const threadPaneRef = useRef<HTMLDivElement>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const selectedConversationButtonRef = useRef<HTMLButtonElement>(null);
  const lastSelectedConversationIdRef = useRef<string | null>(null);
  const previousConversationIdRef = useRef<string | null>(null);
  const previousScrollHeightRef = useRef<number | null>(null);
  const pendingScrollConversationIdRef = useRef<string | null>(null);
  const lastThreadIdRef = useRef<string | null>(null);
  const readMarkerKeyRef = useRef<string | null>(null);
  const activeStorageKey =
    user?.id && conversationId
      ? inboxStateStorageKey(user.id, conversationId)
      : null;
  const activeThreadKey =
    user?.id && conversationId ? `${user.id}:${conversationId}` : null;
  const realtimeConnectionKey = activeThreadKey ?? user?.id ?? null;
  const isRealtimeConnected = Boolean(
    realtimeConnectionKey &&
      realtimeState.key === realtimeConnectionKey &&
      realtimeState.value,
  );
  const isThreadAccessRevoked = Boolean(
    activeThreadKey && revokedThreadKey === activeThreadKey,
  );
  const draft = activeStorageKey
    ? draftState.key === activeStorageKey
      ? draftState.value
      : demoRoleControls ? "" : readDraft(activeStorageKey)
    : "";
  const viewingAttachment = mediaViewer?.threadKey === activeThreadKey && !isThreadAccessRevoked
    ? mediaViewer.attachment : null;
  const activeAttempt = activeStorageKey
    ? attemptState.key === activeStorageKey
      ? attemptState.value
      : demoRoleControls ? null : readStoredAttempt(activeStorageKey)
    : null;
  const selectedFile =
    activeStorageKey && attachmentState.key === activeStorageKey
      ? attachmentState.value
      : null;

  const persistAttempt = useCallback(
    (key: string, value: StoredMessageAttempt) => {
      const currentState = readInboxState(key);
      let nextAttempt = value;
      let nextDraft = currentState.draft;
      if (value.status === "SENT" && !value.draftCleared) {
        if (nextDraft === value.submittedText) nextDraft = "";
        nextAttempt = { ...value, draftCleared: true };
      }
      writeInboxState(key, { draft: nextDraft, attempt: nextAttempt });
      setAttemptState({ key, value: nextAttempt });
      setDraftState((current) =>
        current.key === key ? { key, value: nextDraft } : current,
      );
    },
    [],
  );
  const updateDraft = useCallback(
    (value: string) => {
      if (!activeStorageKey) return;
      setDraftState({ key: activeStorageKey, value });
      if (!demoRoleControls) writeDraft(activeStorageKey, value);
    },
    [activeStorageKey, demoRoleControls],
  );
  const updateAttachment = useCallback(
    (file: File | null) => {
      if (!activeStorageKey) return;
      setAttachmentState({ key: activeStorageKey, value: file });
    },
    [activeStorageKey],
  );
  useEffect(() => {
    if (!activeStorageKey) {
      if (draftState.key !== null) setDraftState({ key: null, value: "" });
      if (attachmentState.key !== null) {
        setAttachmentState({ key: null, value: null });
      }
      if (attemptState.key !== null) setAttemptState({ key: null, value: null });
      return;
    }
    if (draftState.key !== activeStorageKey) {
      setDraftState({ key: activeStorageKey, value: demoRoleControls ? "" : readDraft(activeStorageKey) });
    }
    if (attemptState.key !== activeStorageKey) {
      setAttemptState({
        key: activeStorageKey,
        value: demoRoleControls ? null : readStoredAttempt(activeStorageKey),
      });
    }
  }, [activeStorageKey, attemptState.key, attachmentState.key, demoRoleControls, draftState.key]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  useEffect(() => {
    setThreadActionFeedback(null);
  }, [conversationId]);

  useEffect(() => {
    if (user?.role === "AGENT" && status === "UNASSIGNED") setStatus("");
  }, [status, user?.role]);

  useEffect(() => {
    if (!canFilterOverdue && category === "overdue") setCategory("all");
  }, [canFilterOverdue, category]);

  const pagesQuery = useQuery({
    queryKey: ["facebook-pages", user?.id, isDemo],
    queryFn: (): Promise<FacebookPageListResponseDto> =>
      isDemo ? Promise.resolve(pageListFixture) : getFacebookPages(),
    enabled: Boolean(user && (isDemo || user.role !== "AGENT")),
    select: (pages) => pages.filter((page) => page.isActive),
    refetchInterval: isDemo || user?.role === "AGENT" ? false : 30_000,
  });
  const pageId = pagesQuery.data?.some((page) => page.id === selectedSupervisorPageId)
    ? selectedSupervisorPageId
    : "";

  useEffect(() => {
    if (pagesQuery.isSuccess && selectedSupervisorPageId !== pageId) setPageId("");
  }, [pageId, pagesQuery.isSuccess, selectedSupervisorPageId]);

  const agentInboxPagesQuery = useQuery({
    queryKey: ["agent-inbox-pages", user?.id],
    queryFn: getMyInboxPages,
    enabled: Boolean(user && user.role === "AGENT" && !isDemo),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const demoAgentPages = useMemo(
    () => demoAgentInboxPagePreferences(demoSelectedPageIds),
    [demoSelectedPageIds],
  );
  const agentInboxPages = isDemo
    ? demoAgentPages
    : agentInboxPagesQuery.data;
  const selectedPageIds =
    user?.role === "AGENT" ? agentInboxPages?.selectedPageIds ?? [] : [];
  const canLoadAgentInbox =
    user?.role !== "AGENT" ||
    isDemo ||
    agentInboxPagesQuery.isSuccess ||
    agentInboxPagesQuery.isError;

  const pageSelectionMutation = useMutation({
    mutationFn: updateMyInboxPages,
    onSuccess: (result) => {
      if (user?.id) {
        queryClient.setQueryData(["agent-inbox-pages", user.id], result);
        void queryClient.invalidateQueries({
          queryKey: ["conversations", user.id],
        });
      }
    },
  });

  const {
    mutate: markRead,
    isPending: isMarkReadPending,
    isError: isMarkReadError,
  } = useMutation({
    mutationFn: ({ conversationId: targetId }: { conversationId: string; markerKey: string }) =>
      markConversationRead(targetId),
    onSuccess: (_result, variables) => {
      if (user?.id) {
        void queryClient.invalidateQueries({
          queryKey: ["conversations", user.id],
        });
        void queryClient.invalidateQueries({
          queryKey: ["agent-inbox-pages", user.id],
        });
      }
      readMarkerKeyRef.current = variables.markerKey;
    },
  });

  function savePageSelection(nextPageIds: string[]) {
    if (isDemo) {
      setDemoSelectedPageIds(nextPageIds);
      return;
    }
    pageSelectionMutation.mutate({ selectedPageIds: nextPageIds });
  }

  const conversationFilters = {
    ...(search ? { search } : {}),
    ...(status ? { status } : {}),
    ...(user?.role === "AGENT" && selectedPageIds.length ? { pageIds: selectedPageIds } : {}),
    ...(user?.role !== "AGENT" && pageId ? { pageId } : {}),
    ...(unreadOnly ? { unreadOnly: true } : {}),
    ...(needsReplyOnly ? { needsReplyOnly: true } : {}),
    ...(overdueOnly ? { overdueOnly: true } : {}),
  };
  const reviewSelectionScope = JSON.stringify([reviewOnly, conversationFilters]);
  useEffect(() => {
    setReviewSelection({});
    setBulkReviewFeedback("");
  }, [reviewSelectionScope]);
  const conversationsQueryKey = [
    "conversations", user?.id, isDemo, conversationFilters, reviewOnly,
  ] as const;

  const conversationsQuery = useInfiniteQuery({
    queryKey: conversationsQueryKey,
    queryFn: ({ pageParam }) =>
      isDemo
        ? Promise.resolve(
            demoConversationPage(
              search,
              status,
              pageId,
              selectedPageIds,
              unreadOnly,
              needsReplyOnly,
              canFilterOverdue && overdueOnly,
              pageParam,
            ),
          )
        : listConversations({
            ...conversationFilters,
            ...(reviewOnly ? { unverifiedPageRepliesOnly: true } : {}),
            page: pageParam,
            limit: PAGE_SIZE,
          }),
    enabled: Boolean(user && canLoadAgentInbox),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page * lastPage.limit < lastPage.total
        ? lastPage.page + 1
        : undefined,
    refetchInterval: (query) => {
      if (!user || isDemo) return false;
      if (errorStatus(query.state.error) === 429) {
        return Math.max(1_000, conversationListRetryDelay());
      }
      return isRealtimeConnected ? false : 15_000;
    },
    refetchIntervalInBackground: false,
  });

  const conversationQuery = useQuery({
    queryKey: ["conversation", user?.id, isDemo, conversationId],
    queryFn: () =>
      isDemo
        ? Promise.resolve(demoConversationDetail(conversationId!))
        : getConversation(conversationId!),
    enabled: Boolean(user && conversationId),
    refetchInterval:
      user && !isDemo && conversationId && !isRealtimeConnected && !isThreadAccessRevoked
        ? 5_000
        : false,
    refetchIntervalInBackground: false,
  });

  const isSupervisor = user?.role === "ADMIN" || user?.role === "SUPER_ADMIN";
  const pageAgentMembershipsQuery = useQuery({
    queryKey: ["page-agents", conversationQuery.data?.pageId],
    queryFn: (): Promise<PageAgentMembershipListResponseDto> =>
      getPageAgentMemberships(conversationQuery.data!.pageId),
    enabled: Boolean(
      user &&
        isSupervisor &&
        !isDemo &&
        conversationQuery.data?.pageId,
    ),
  });

  const {
    fetchNextPage: fetchNextConversationPage,
    hasNextPage: hasNextConversationPage,
    isFetching: isFetchingConversations,
    isFetchNextPageError: isConversationPaginationError,
  } = conversationsQuery;

  useEffect(() => {
    const root = conversationViewportRef.current;
    const target = nextConversationPageRef.current;
    if (!root || !target || !hasNextConversationPage ||
        isFetchingConversations || isConversationPaginationError) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void fetchNextConversationPage({ cancelRefetch: false });
    }, { root, rootMargin: "0px 0px 160px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [fetchNextConversationPage, hasNextConversationPage, isFetchingConversations, isConversationPaginationError]);

  const messagesQuery = useInfiniteQuery({
    queryKey: ["conversation-messages", user?.id, isDemo, conversationId],
    queryFn: ({ pageParam }) =>
      isDemo
        ? Promise.resolve(demoConversationMessages(conversationId!))
        : listConversationMessages(conversationId!, {
            ...(pageParam ? { before: pageParam } : {}),
            limit: MESSAGE_PAGE_SIZE,
          }),
    enabled: Boolean(user && conversationId && conversationQuery.data),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    refetchInterval:
      user && !isDemo && conversationId && !isRealtimeConnected && !isThreadAccessRevoked
        ? 7_500
        : false,
    refetchIntervalInBackground: false,
  });

  const replyEligibilityQuery = useQuery({
    queryKey: ["reply-eligibility", user?.id, isDemo, conversationId],
    queryFn: () => getConversationReplyEligibility(conversationId!),
    enabled: Boolean(user && conversationId && conversationQuery.data && !isDemo),
    retry: false,
    refetchInterval:
      user && conversationId && !isDemo && !isRealtimeConnected && !isThreadAccessRevoked
        ? 15_000
        : false,
    refetchIntervalInBackground: false,
  });

  const messageAttemptQuery = useQuery({
    queryKey: [
      "conversation-message-attempt",
      user?.id,
      conversationId,
      activeAttempt?.requestId,
    ],
    queryFn: () =>
      getConversationMessageAttempt(conversationId!, activeAttempt!.requestId),
    enabled: Boolean(
      user &&
        conversationId &&
        !isDemo &&
        activeAttempt &&
        (activeAttempt.status === "PENDING" || activeAttempt.status === "UNKNOWN"),
    ),
    retry: false,
    refetchInterval: (query) => {
      if (query.state.error) return false;
      const currentStatus =
        query.state.data?.attempt.status ?? activeAttempt?.status;
      if (currentStatus === "PENDING") return isRealtimeConnected ? 1_500 : 5_000;
      if (currentStatus === "UNKNOWN") return isRealtimeConnected ? 5_000 : 10_000;
      return false;
    },
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (!user?.id || isDemo || demoRoleControls || !realtimeConnectionKey) return;
    let disposed = false;
    let cleanupSocket: (() => void) | null = null;

    let inboxRefreshTimer: number | undefined;
    const refreshInbox = () => {
      if (inboxRefreshTimer !== undefined) return;
      inboxRefreshTimer = window.setTimeout(() => {
        inboxRefreshTimer = undefined;
        if (conversationListRetryDelay() > 0) return;
        void queryClient.invalidateQueries({ queryKey: ["conversations", user.id] });
        void queryClient.invalidateQueries({ queryKey: ["agent-inbox-pages", user.id] });
      }, 2_000);
    };

    const refreshOpenThread = () => {
      void queryClient.invalidateQueries({
        queryKey: ["conversation", user.id, isDemo, conversationId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["conversation-messages", user.id, isDemo, conversationId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["reply-eligibility", user.id, isDemo, conversationId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["conversation-message-attempt", user.id, conversationId],
      });
    };

    void import("../lib/realtime")
      .then(({ createRealtimeClient }) => {
        if (disposed) return;
        const socket = createRealtimeClient(() => realtimeAccessToken);

        const onConnect = () => {
          if (disposed) return;
          setRealtimeState({ key: realtimeConnectionKey, value: true });
          refreshInbox();
          if (!conversationId || !activeThreadKey) return;
          refreshOpenThread();
          socket.emit("conversation.join", { conversationId }, (ack: unknown) => {
            if (disposed || user.role !== "AGENT") return;
            const hasError =
              typeof ack === "object" &&
              ack !== null &&
              "error" in ack &&
              Boolean(ack.error);
            if (hasError) {
              setRevokedThreadKey(activeThreadKey);
            } else {
              setRevokedThreadKey((current) =>
                current === activeThreadKey ? null : current,
              );
            }
          });
        };

        const onDisconnect = () => {
          if (!disposed) setRealtimeState({ key: realtimeConnectionKey, value: false });
        };

        const onConversationEvent = (payload: unknown) => {
          if (typeof payload !== "object" || payload === null) return;
          const event = payload as {
            conversationId?: unknown;
            assignedAgentId?: unknown;
            previousAgentId?: unknown;
          };
          if (typeof event.conversationId !== "string") return;
          refreshInbox();
          if (!activeThreadKey || event.conversationId !== conversationId) return;

          if (user.role === "AGENT") {
            if (
              event.previousAgentId === user.id &&
              event.assignedAgentId !== user.id
            ) {
              setRevokedThreadKey(activeThreadKey);
            } else if (event.assignedAgentId === user.id) {
              setRevokedThreadKey((current) =>
                current === activeThreadKey ? null : current,
              );
            }
          }
          refreshOpenThread();
        };

        socket.on("connect", onConnect);
        socket.on("disconnect", onDisconnect);
        socket.on("connect_error", onDisconnect);
        socket.on("conversation.assigned", onConversationEvent);
        socket.on("conversation.reassigned", onConversationEvent);
        socket.on("conversation.status_changed", onConversationEvent);
        socket.on("message.received", onConversationEvent);
        socket.on("message.sent", onConversationEvent);
        socket.connect();

        cleanupSocket = () => {
          socket.off("connect", onConnect);
          socket.off("disconnect", onDisconnect);
          socket.off("connect_error", onDisconnect);
          socket.off("conversation.assigned", onConversationEvent);
          socket.off("conversation.reassigned", onConversationEvent);
          socket.off("conversation.status_changed", onConversationEvent);
          socket.off("message.received", onConversationEvent);
          socket.off("message.sent", onConversationEvent);
          if (socket.connected && conversationId)
            socket.emit("conversation.leave", { conversationId });
          socket.disconnect();
        };
      })
      .catch(() => {
        if (!disposed) setRealtimeState({ key: realtimeConnectionKey, value: false });
      });

    return () => {
      disposed = true;
      cleanupSocket?.();
      window.clearTimeout(inboxRefreshTimer);
      setRealtimeState((current) =>
        current.key === realtimeConnectionKey
          ? { key: realtimeConnectionKey, value: false }
          : current,
      );
    };
  }, [activeThreadKey, conversationId, demoRoleControls, isDemo, queryClient, realtimeAccessToken, realtimeConnectionKey, user?.id, user?.role]);

  useEffect(() => {
    if (user?.role !== "AGENT" || !activeThreadKey) return;
    if (
      errorStatus(conversationQuery.error) === 403 ||
      errorStatus(conversationQuery.error) === 404 ||
      errorStatus(replyEligibilityQuery.error) === 403 ||
      errorStatus(replyEligibilityQuery.error) === 404
    ) {
      setRevokedThreadKey(activeThreadKey);
    }
  }, [
    activeThreadKey,
    conversationQuery.error,
    replyEligibilityQuery.error,
    user?.role,
  ]);

  const sendMessageMutation = useMutation({
    mutationFn: ({ conversationId: targetId, text, requestId, file, humanAgentConfirmed }: SendMessageVariables) =>
      file
        ? sendConversationMediaMessage(targetId, { text, requestId, file, humanAgentConfirmed })
        : sendConversationMessage(targetId, { text, requestId, humanAgentConfirmed }),
    onSuccess: async (result, variables) => {
      const attempt = result.attempt;
      const attemptQueryKey = [
        "conversation-message-attempt",
        variables.userId,
        variables.conversationId,
        variables.requestId,
      ] as const;
      // A status lookup can start while the send is still PENDING. Discard
      // that older response before applying the send result so it cannot
      // overwrite a newer SENT, FAILED, or UNKNOWN state.
      await queryClient.cancelQueries({ queryKey: attemptQueryKey });
      queryClient.setQueryData(attemptQueryKey, result);
      persistAttempt(variables.storageKey, {
        id: attempt.id,
        requestId: attempt.requestId,
        status: attempt.status,
        errorCode: attempt.errorCode,
        statusMessage: attemptMessage(attempt.message),
        submittedText: variables.text,
        isMedia: Boolean(variables.file),
        humanAgentConfirmed: variables.humanAgentConfirmed,
        submittedFileName: variables.file?.name ?? null,
      });
      if (attempt.status === "SENT") {
        if (variables.file) {
          setAttachmentState((current) =>
            current.key === variables.storageKey
              ? { key: variables.storageKey, value: null }
              : current,
          );
        }
        void queryClient.invalidateQueries({
          queryKey: ["conversation", variables.userId, isDemo, variables.conversationId],
        });
        void queryClient.invalidateQueries({
          queryKey: [
            "conversation-messages",
            variables.userId,
            isDemo,
            variables.conversationId,
          ],
        });
        void queryClient.invalidateQueries({
          queryKey: ["conversations", variables.userId],
        });
        void queryClient.invalidateQueries({
          queryKey: ["agent-inbox-pages", variables.userId],
        });
      }
      if (attempt.status === "PENDING" || attempt.status === "UNKNOWN") {
        void queryClient.invalidateQueries({ queryKey: attemptQueryKey });
      }
    },
    onError: async (error, variables) => {
      const attemptQueryKey = [
        "conversation-message-attempt",
        variables.userId,
        variables.conversationId,
        variables.requestId,
      ] as const;
      await queryClient.cancelQueries({ queryKey: attemptQueryKey });
      if (
        user?.role === "AGENT" &&
        (errorStatus(error) === 403 || errorStatus(error) === 404)
      ) {
        setRevokedThreadKey(`${variables.userId}:${variables.conversationId}`);
        void queryClient.invalidateQueries({
          queryKey: ["conversation", variables.userId, isDemo, variables.conversationId],
        });
        void queryClient.invalidateQueries({
          queryKey: ["conversations", variables.userId],
        });
      }
      const isDefinitiveFailure =
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408 &&
        error.status !== 429;
      persistAttempt(variables.storageKey, {
        requestId: variables.requestId,
        status: isDefinitiveFailure ? "FAILED" : "UNKNOWN",
        errorCode: error instanceof ApiError ? error.code ?? null : null,
        statusMessage: isDefinitiveFailure
          ? error.message
          : "Delivery could not be confirmed. We will check the send status before offering another send.",
        submittedText: variables.text,
        isMedia: Boolean(variables.file),
        humanAgentConfirmed: variables.humanAgentConfirmed,
        submittedFileName: variables.file?.name ?? null,
      });
      if (!isDefinitiveFailure) {
        void queryClient.invalidateQueries({ queryKey: attemptQueryKey });
      }
    },
  });

  const statusDialogRef = useRef<HTMLDialogElement>(null);
  const [statusConfirmation, setStatusConfirmation] = useState<{
    conversationId: string;
    status: "RESOLVED" | "CLOSED";
  } | null>(null);
  const [resolutionOutcome, setResolutionOutcome] =
    useState<ChangeConversationStatusDto["outcome"]>();

  useLayoutEffect(() => {
    const dialog = statusDialogRef.current;
    if (!statusConfirmation || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [statusConfirmation]);

  useEffect(() => {
    setStatusConfirmation(null);
  }, [conversationId]);

  const activeReviewThread = useRef<string | undefined>(undefined);
  useEffect(() => {
    activeReviewThread.current = reviewOnly ? conversationId : undefined;
  }, [conversationId, reviewOnly]);

  async function refreshReviewedReplies(ids: string[]) {
    if (reviewOnly && ids.length) {
      setLeavingReviewIds(ids);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 160));
      }
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["conversations", user?.id] }),
      queryClient.invalidateQueries({ queryKey: ["agent-inbox-pages", user?.id] }),
      ...ids.flatMap((id) => [
        queryClient.invalidateQueries({ queryKey: ["conversation", user?.id, isDemo, id] }),
        queryClient.invalidateQueries({ queryKey: ["conversation-messages", user?.id, isDemo, id] }),
      ]),
    ]);
    if (conversationId && ids.includes(conversationId) && activeReviewThread.current === conversationId) {
      const pages = queryClient.getQueryData<typeof conversationsQuery.data>(conversationsQueryKey)?.pages;
      const available = pages?.flatMap((page) => page.items).filter((item) => !ids.includes(item.id)) ?? [];
      const index = conversationItems.findIndex(({ id }) => id === conversationId);
      const next = conversationItems.slice(index + 1).find((item) => available.some(({ id }) => id === item.id))
        ?? available[0];
      if (next) selectConversation(next.id);
      else navigate(inboxLocation("/inbox"));
    }
    setLeavingReviewIds([]);
  }

  function inboxLocation(pathname: string) {
    const query = searchParams.toString();
    return { pathname, search: query ? `?${query}` : "" };
  }

  function toggleReviewFilter() {
    const next = new URLSearchParams(searchParams);
    if (reviewOnly) next.delete("filter");
    else next.set("filter", "unverified");
    setSearchParams(next);
    setReviewSelection({});
    setBulkReviewFeedback("");
  }

  const [replyReviewAnnouncement, setReplyReviewAnnouncement] = useState("");
  const [undoReply, setUndoReply] = useState<{ conversationId: string; messageId: string } | null>(null);
  useEffect(() => {
    if (!undoReply) return;
    const timer = window.setTimeout(() => setUndoReply(null), 55_000);
    return () => window.clearTimeout(timer);
  }, [undoReply]);
  const confirmReplyMutation = useMutation({
    mutationFn: ({ conversationId: targetId, messageId, decision }: {
      conversationId: string; messageId: string; decision: "human" | "automated" | "undo";
    }) => confirmExternalHumanReply(targetId, messageId, decision),
    onSuccess: async (updated, { conversationId: targetId, messageId, decision }) => {
      queryClient.setQueryData(["conversation", user?.id, isDemo, targetId], updated);
      if (decision !== "undo") {
        queryClient.setQueryData<InfiniteData<ConversationMessageListResponseDto>>(
          ["conversation-messages", user?.id, isDemo, targetId],
          (current) => current && {
            ...current,
            pages: current.pages.map((page) => ({
              ...page,
              items: page.items.map((item) => item.id === messageId ? {
                ...item,
                replyOrigin: decision,
                replyClassification: {
                  classificationSource: "agent",
                  classificationReasons: item.replyClassification?.classificationReasons ?? [],
                  classifiedAt: new Date().toISOString(),
                  classifiedByAgentId: user?.id,
                  classifiedByName: user?.fullName ?? undefined,
                },
              } : item),
            })),
          },
        );
      }
      setUndoReply(decision === "undo" ? null : { conversationId: targetId, messageId });
      if (reviewOnly && decision !== "undo") {
        toast.success(decision === "automated" ? "Marked automated" : "Marked human", {
          duration: 55_000,
          action: { label: "Undo", onClick: () => confirmReplyMutation.mutate({ conversationId: targetId, messageId, decision: "undo" }) },
        });
      }
      await refreshReviewedReplies(decision === "undo" ? [] : [targetId]);
      if (decision === "undo") {
        void queryClient.invalidateQueries({ queryKey: ["conversation-messages", user?.id, isDemo, targetId] });
      }
      const message = decision === "automated"
        ? "Marked as automated. Only a human reply clears Needs reply."
        : decision === "undo" ? "Reply decision undone." : "Human reply confirmed.";
      setThreadActionFeedback(null);
      setReplyReviewAnnouncement(message);
    },
    onError: (error, { conversationId: targetId }) => {
      setThreadActionFeedback({
        conversationId: targetId,
        kind: "error",
        message: errorMessage(error, "Could not update the reply decision."),
      });
    },
  });

  const [bulkReviewFeedback, setBulkReviewFeedback] = useState("");
  const bulkReview = useMutation({
    mutationFn: async (decision: "human" | "automated") => {
      const targets = Object.entries(reviewSelection);
      const succeeded = await bulkReviewExternalReplies(targets, decision);
      return { succeeded, total: targets.length, decision };
    },
    onSuccess: async ({ succeeded, total, decision }) => {
      const successIds = succeeded.map(([id]) => id);
      setReviewSelection((current) => Object.fromEntries(
        Object.entries(current).filter(([id]) => !successIds.includes(id)),
      ));
      setBulkReviewFeedback(`${succeeded.length} of ${total} replies updated.`);
      if (succeeded.length) {
        toast.success(`${succeeded.length} marked ${decision}`, {
          duration: 55_000,
          action: { label: "Undo", onClick: async () => {
            const restored = (await bulkReviewExternalReplies(succeeded, "undo")).length;
            toast.info(`${restored} of ${succeeded.length} decisions undone.`);
            void queryClient.invalidateQueries({ queryKey: ["conversations", user?.id] });
            void queryClient.invalidateQueries({ queryKey: ["conversation", user?.id] });
            void queryClient.invalidateQueries({ queryKey: ["conversation-messages", user?.id] });
          } },
        });
      }
      await refreshReviewedReplies(successIds);
    },
  });

  const selectAllReview = useMutation({
    mutationFn: async (scope: string) => {
      const selected: Record<string, string> = {};
      for (let page = 1; ; page += 1) {
        const result = await listConversations({ ...conversationFilters, unverifiedPageRepliesOnly: true, page, limit: 100 });
        for (const item of result.items) {
          if (item.replyReviewMessageId) selected[item.id] = item.replyReviewMessageId;
        }
        if (page * result.limit >= result.total) return { scope, selected };
      }
    },
    onSuccess: ({ scope, selected }) => {
      if (scope === reviewSelectionScope) setReviewSelection(selected);
    },
    onError: () => setBulkReviewFeedback("Could not select all replies. Try again."),
  });

  const statusMutation = useMutation({
    mutationFn: ({ conversationId: targetId, status: nextStatus, outcome }: {
      conversationId: string;
    } & ChangeConversationStatusDto) => changeConversationStatus(targetId, { status: nextStatus, outcome }),
    onSuccess: async (updatedConversation, variables) => {
      if (user?.id) {
        queryClient.setQueryData(
          ["conversation", user.id, isDemo, variables.conversationId],
          updatedConversation,
        );
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["conversations", user.id] }),
          queryClient.invalidateQueries({
            queryKey: ["reply-eligibility", user.id, isDemo, variables.conversationId],
          }),
          queryClient.invalidateQueries({ queryKey: ["agent-inbox-pages", user.id] }),
        ]);
      }
      setThreadActionFeedback({
        conversationId: variables.conversationId,
        kind: "notice",
        message: "Conversation status updated.",
      });
    },
    onError: (error, variables) => {
      setThreadActionFeedback({
        conversationId: variables.conversationId,
        kind: "error",
        message: errorMessage(error, "Conversation status could not be updated."),
      });
    },
  });

  const assignmentMutation = useMutation({
    mutationFn: ({ conversationId: targetId, agentId }: {
      conversationId: string;
      agentId: string;
    }) => assignConversation(targetId, { agentId }),
    onSuccess: async (outcome, variables) => {
      if (user?.id) {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: ["conversation", user.id, isDemo, variables.conversationId],
          }),
          queryClient.invalidateQueries({ queryKey: ["conversations", user.id] }),
          queryClient.invalidateQueries({ queryKey: ["agent-inbox-pages", user.id] }),
          queryClient.invalidateQueries({ queryKey: ["page-agents"] }),
        ]);
      }
      setAssignmentSelection({ key: variables.conversationId, value: variables.agentId });
      setThreadActionFeedback({
        conversationId: variables.conversationId,
        kind: "notice",
        message:
          outcome.status === "unchanged"
            ? "This conversation is already assigned to that agent."
            : "Conversation assigned.",
      });
    },
    onError: (error, variables) => {
      setThreadActionFeedback({
        conversationId: variables.conversationId,
        kind: "error",
        message: errorMessage(error, "Conversation could not be assigned."),
      });
    },
  });

  const attemptLookupError = messageAttemptQuery.error;
  const canResubmitMissingAttempt =
    activeAttempt?.status === "UNKNOWN" && !activeAttempt.id &&
    attemptLookupError instanceof ApiError &&
    attemptLookupError.status === 404 &&
    attemptLookupError.code === "MESSAGE_SEND_ATTEMPT_NOT_FOUND";

  function sendDraft(
    text: string,
    file: File | null = selectedFile,
    humanAgentConfirmed = false,
    existingRequestId?: string,
  ) {
    if (!user?.id || !conversationId || !activeStorageKey || isDemo || demoRoleControls) return;
    if (
      sendMessageMutation.isPending ||
      activeAttempt?.status === "PENDING" ||
      (activeAttempt?.status === "UNKNOWN" && !existingRequestId)
    ) {
      return;
    }
    if (file && text.trim()) {
      setSendSetupError("Send text and an attachment as separate replies.");
      return;
    }
    if (!text.trim() && !file) return;
    let requestId: string;
    try {
      requestId = existingRequestId ?? createRequestId();
    } catch (error) {
      setSendSetupError(errorMessage(error, "A secure request ID could not be created."));
      return;
    }
    setSendSetupError(null);
    persistAttempt(activeStorageKey, {
      requestId,
      status: "PENDING",
      errorCode: null,
      statusMessage: null,
      submittedText: text,
      isMedia: Boolean(file),
      humanAgentConfirmed,
      submittedFileName: file?.name ?? null,
    });
    sendMessageMutation.mutate({
      userId: user.id,
      conversationId,
      storageKey: activeStorageKey,
      requestId,
      text,
      file,
      humanAgentConfirmed,
    });
  }

  function retryOrCheckAttempt(humanAgentConfirmed: boolean) {
    if (!activeAttempt) return;
    if (activeAttempt.status === "UNKNOWN" && !canResubmitMissingAttempt) {
      void messageAttemptQuery.refetch({ cancelRefetch: false });
      return;
    }
    if (activeAttempt.status === "FAILED" || canResubmitMissingAttempt) {
      if (replyEligibilityQuery.data?.allowed !== true) {
        setSendSetupError(
          replyEligibilityQuery.data?.reason?.trim() ||
            "Reply eligibility could not be checked. Try again before retrying.",
        );
        return;
      }
      if (
        replyEligibilityQuery.data?.humanAgentConfirmationRequired === true &&
        !humanAgentConfirmed
      ) {
        setSendSetupError("Confirm this is a manual, non-promotional support reply before retrying.");
        return;
      }
      if (
        activeAttempt.isMedia &&
        (!selectedFile || selectedFile.name !== activeAttempt.submittedFileName)
      ) {
        setSendSetupError("Choose the same attachment again to retry this send.");
        return;
      }
      sendDraft(
        activeAttempt.submittedText,
        activeAttempt.isMedia ? selectedFile : null,
        humanAgentConfirmed,
        canResubmitMissingAttempt ? activeAttempt.requestId : undefined,
      );
    }
  }

  const conversationItems = useMemo(() => {
    const items = conversationsQuery.data?.pages.flatMap((page) => page.items) ?? [];
    const seen = new Set<string>();
    return items.filter(({ id }) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [conversationsQuery.data]);
  const conversationTotal = conversationsQuery.data?.pages[0]?.total ?? 0;
  const conversation = conversationQuery.data;
  const manualAssignments = isSupervisor
    ? conversation?.assignments.filter(({ assignmentType }) => assignmentType === "MANUAL" || assignmentType === "TRANSFER") ?? []
    : [];
  const selectedAssignmentId = assignmentSelection.key === conversation?.id
    ? assignmentSelection.value
    : conversation?.assignedAgentId ?? "";
  const eligibility: ConversationReplyEligibilityResponseDto = isDemo || demoRoleControls
    ? {
        allowed: false,
        reason: "Replies are disabled in preview. Text typed here is temporary.",
        expiresAt: null,
        humanAgentConfirmationRequired: false,
      }
    : replyEligibilityQuery.data ?? {
        allowed: false,
        reason: replyEligibilityQuery.isError
          ? errorMessage(replyEligibilityQuery.error, "Reply eligibility could not be checked.")
          : "Checking reply eligibility…",
        expiresAt: null,
        humanAgentConfirmationRequired: false,
      };
  const composerEligibility: ConversationReplyEligibilityResponseDto =
    !eligibility.allowed && !eligibility.reason?.trim()
      ? {
          ...eligibility,
          reason: "Replies are not available for this conversation.",
        }
      : eligibility;
  const composerStatus = toReplyStatus(canResubmitMissingAttempt ? "FAILED" : activeAttempt?.status);
  const composerStatusMessage = canResubmitMissingAttempt
    ? "The server has no record of this send. Retry to submit it with the same request ID."
    : activeAttempt?.status === "UNKNOWN" && messageAttemptQuery.isFetching
      ? "Checking send status…"
      : activeAttempt?.status === "UNKNOWN" && attemptLookupError
        ? errorMessage(attemptLookupError, "The status check failed. Select Check status to try again.")
        : activeAttempt?.statusMessage;
  const timelineMessages = useMemo(
    () =>
      (messagesQuery.data?.pages.flatMap((page) => page.items) ?? []).sort(
        (first, second) =>
          Date.parse(first.sentAt) - Date.parse(second.sentAt) ||
          first.id.localeCompare(second.id),
      ),
    [messagesQuery.data],
  );
  const newestUnverifiedReply = conversation && needsReply(conversation)
    ? timelineMessages.filter((message) =>
        !metaSystemNote(message) &&
        ["unverified", "unknown", "likely_human"].includes(message.replyOrigin ?? "") &&
        Boolean(conversation.lastInboundAt && Date.parse(message.sentAt) >= Date.parse(conversation.lastInboundAt)),
      ).at(-1)
    : undefined;
  const { mutate: decideReply, isPending: decidingReply } = confirmReplyMutation;
  useEffect(() => {
    if (!conversationId || !newestUnverifiedReply || isDemo || isThreadAccessRevoked || decidingReply) return;
    function keyboardReview(event: globalThis.KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey) return;
      if (!(event.target instanceof HTMLElement) || !event.target.closest(".inbox-thread-pane")) return;
      if (event.target.closest("input, textarea, select, [contenteditable], dialog")) return;
      const threadShortcut = event.altKey && event.shiftKey;
      const focusedShortcut = !event.altKey && !event.shiftKey && event.target.closest(".inbox-reply-review");
      if (!threadShortcut && !focusedShortcut) return;
      const key = event.code;
      if (key !== "KeyH" && key !== "KeyA") return;
      event.preventDefault();
      decideReply({ conversationId: conversationId!, messageId: newestUnverifiedReply!.id, decision: key === "KeyH" ? "human" : "automated" });
    }
    document.addEventListener("keydown", keyboardReview);
    return () => document.removeEventListener("keydown", keyboardReview);
  }, [conversationId, newestUnverifiedReply, isDemo, isThreadAccessRevoked, decidingReply, decideReply]);
  const mediaGallery = useMemo(() => {
    if (!viewingAttachment || demoRoleControls) return [];
    const items = timelineMessages.flatMap((message) => getMessageAttachments(message.metadata, message.messageType).map((item) => ({
      ...item,
      caption: `${message.direction === "INBOUND" ? conversation?.contact.displayName || "Customer" : message.senderType === "PAGE" ? conversation?.page.name || "Page" : messageSender(message)} · ${formatTime(message.sentAt)}`,
    })))
      .filter(({ kind }) => kind === "image" || kind === "video");
    if (!items.some((item) => item.url === viewingAttachment.url)) items.push({ ...viewingAttachment, caption: viewingAttachment.caption ?? "" });
    return [...new Map(items.map((item) => [item.url, item])).values()];
  }, [timelineMessages, viewingAttachment, demoRoleControls, conversation?.contact.displayName, conversation?.page.name]);

  function openAttachment(attachment: Attachment) {
    if (activeThreadKey && !demoRoleControls) setMediaViewer({ threadKey: activeThreadKey, attachment });
  }


  const polledAttempt = messageAttemptQuery.data?.attempt;
  useEffect(() => {
    if (
      !activeStorageKey ||
      !activeAttempt ||
      !polledAttempt ||
      polledAttempt.requestId !== activeAttempt.requestId
    ) {
      return;
    }
    const nextAttempt: StoredMessageAttempt = {
      id: polledAttempt.id,
      requestId: polledAttempt.requestId,
      status: polledAttempt.status,
      errorCode: polledAttempt.errorCode,
      statusMessage: attemptMessage(polledAttempt.message),
      submittedText: activeAttempt.submittedText,
      draftCleared: activeAttempt.draftCleared,
      isMedia: activeAttempt.isMedia,
      humanAgentConfirmed: activeAttempt.humanAgentConfirmed === true,
      submittedFileName: activeAttempt.submittedFileName,
    };
    if (
      activeAttempt.id === nextAttempt.id &&
      activeAttempt.status === nextAttempt.status &&
      activeAttempt.errorCode === nextAttempt.errorCode &&
      activeAttempt.statusMessage === nextAttempt.statusMessage &&
      (activeAttempt.status !== "SENT" || activeAttempt.draftCleared)
    ) {
      return;
    }
    persistAttempt(activeStorageKey, nextAttempt);
    if (nextAttempt.status === "SENT" && user?.id) {
      if (nextAttempt.isMedia) {
        setAttachmentState((current) =>
          current.key === activeStorageKey
            ? { key: activeStorageKey, value: null }
            : current,
        );
      }
      void queryClient.invalidateQueries({
        queryKey: ["conversation", user.id, isDemo, conversationId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["conversation-messages", user.id, isDemo, conversationId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["conversations", user.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["agent-inbox-pages", user.id],
      });
    }
  }, [
    activeAttempt,
    activeStorageKey,
    conversationId,
    isDemo,
    persistAttempt,
    polledAttempt,
    queryClient,
    user?.id,
  ]);

  useEffect(() => {
    if (
      !user?.id ||
      !conversationId ||
      isDemo ||
      !conversationQuery.data ||
      !messagesQuery.isSuccess ||
      messagesQuery.isFetching
    ) {
      return;
    }
    const latestMessageId = timelineMessages.at(-1)?.id ?? "empty";
    const markerKey = `${user.id}:${conversationId}:${latestMessageId}`;
    if (readMarkerKeyRef.current === markerKey || isMarkReadPending) return;
    readMarkerKeyRef.current = markerKey;
    markRead({ conversationId, markerKey });
  }, [
    conversationId,
    conversationQuery.data,
    isDemo,
    isMarkReadPending,
    markRead,
    messagesQuery.isSuccess,
    messagesQuery.isFetching,
    timelineMessages,
    user?.id,
  ]);

  useLayoutEffect(() => {
    if (!conversationId) {
      previousScrollHeightRef.current = null;
      pendingScrollConversationIdRef.current = null;
      lastThreadIdRef.current = null;
      return;
    }
    const list = messageListRef.current;
    if (!list || !messagesQuery.data) return;
    const previousHeight = previousScrollHeightRef.current;
    if (
      previousHeight !== null &&
      pendingScrollConversationIdRef.current === conversationId
    ) {
      list.scrollTop += list.scrollHeight - previousHeight;
    } else if (lastThreadIdRef.current !== conversationId) {
      list.scrollTop = list.scrollHeight;
    }
    previousScrollHeightRef.current = null;
    pendingScrollConversationIdRef.current = null;
    lastThreadIdRef.current = conversationId;
  }, [conversationId, messagesQuery.data]);

  useLayoutEffect(() => {
    const previousId = previousConversationIdRef.current;
    previousConversationIdRef.current = conversationId ?? null;
    if (!window.matchMedia("(max-width: 1024px)").matches) return;
    if (conversationId && previousId !== conversationId) {
      threadPaneRef.current?.focus();
    } else if (!conversationId && previousId) {
      const target = selectedConversationButtonRef.current ?? listHeadingRef.current;
      target?.focus({ preventScroll: true });
      selectedConversationButtonRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [conversationId]);

  async function returnToSignIn() {
    try {
      await signOut();
    } catch {
      // The local session is cleared by the session provider if logout fails.
    }
    navigate("/login", { replace: true });
  }

  function selectConversation(id: string) {
    lastSelectedConversationIdRef.current = id;
    navigate(inboxLocation(`/inbox/${encodeURIComponent(id)}`));
  }

  function loadOlderMessages() {
    if (!messageListRef.current || !messagesQuery.hasNextPage || messagesQuery.isFetching) {
      return;
    }
    previousScrollHeightRef.current = messageListRef.current.scrollHeight;
    pendingScrollConversationIdRef.current = conversationId ?? null;
    void messagesQuery.fetchNextPage({ cancelRefetch: false }).then((result) => {
      if (result.isFetchNextPageError && pendingScrollConversationIdRef.current === conversationId) {
        previousScrollHeightRef.current = null;
        pendingScrollConversationIdRef.current = null;
      }
    });
  }

  const availablePageCount = user?.role === "AGENT" ? agentInboxPages?.items.length : pagesQuery.data?.length;
  const showPageName = availablePageCount !== 1;
  const replyWindow = composerEligibility.allowed && composerEligibility.expiresAt
    ? replyWindowLabel(composerEligibility.expiresAt, conversation?.lastInboundAt)
    : null;
  const firstConversationPage = conversationsQuery.data?.pages[0];
  const tabCounts = firstConversationPage?.tabCounts;
  const inboxTabs = [
    { id: "all", label: "All", count: undefined },
    { id: "unread", label: "Unread", count: tabCounts?.unread },
    { id: "needs-reply", label: "Needs reply", count: tabCounts?.needsReply },
    ...(canFilterOverdue ? [{ id: "overdue" as const, label: "Overdue", count: tabCounts?.overdue }] : []),
  ] as const;

  const alternateConversationPage = queryClient.getQueryData<typeof conversationsQuery.data>(
    ["conversations", user?.id, isDemo, conversationFilters, !reviewOnly],
  )?.pages[0];
  const reviewCount = firstConversationPage?.unverifiedReplyTotal
    ?? (reviewOnly ? firstConversationPage?.total : undefined)
    ?? alternateConversationPage?.unverifiedReplyTotal;

  const conversationListErrorStatus = errorStatus(conversationsQuery.error);
  const conversationDetailErrorStatus = errorStatus(conversationQuery.error);
  const messageHistoryErrorStatus = errorStatus(messagesQuery.error);

  return (
    <div className="route-screen inbox-screen">
      <header className="page-heading inbox-heading sr-only">
        <div>
          <p className="eyebrow">Workspace</p>
          <h1>{user?.role === "AGENT" ? "My Inbox" : "Inbox"}</h1>
          <p className="page-description">
            {user?.role === "AGENT"
              ? "Your assigned conversations, with their stored Page history."
              : "Conversations across your available Pages, with their stored history."}
          </p>
        </div>
        {isDemo && <span className="preview-badge">Sample data</span>}
      </header>

      <div className={`inbox-layout${conversationId ? " has-selection" : ""}`}>
        <Card className="inbox-list-pane" as="section" aria-labelledby="inbox-list-title">
          <div className="inbox-list-heading">
            <h2 id="inbox-list-title" ref={listHeadingRef} tabIndex={-1}>
              {user?.role === "AGENT" ? "Assigned conversations" : "Conversations"}
            </h2>
            {conversationsQuery.isSuccess && (
              <span className="inbox-list-count" aria-label={`${conversationTotal} conversations`}>
                {conversationTotal.toLocaleString()}
              </span>
            )}
            <Button
              aria-label="Refresh inbox"
              className="inbox-list-refresh"
              disabled={conversationsQuery.isFetching || pagesQuery.isFetching || agentInboxPagesQuery.isFetching}
              onClick={async () => {
                if (user?.role === "AGENT") {
                  if (!isDemo) await agentInboxPagesQuery.refetch();
                } else {
                  await pagesQuery.refetch();
                }
                void queryClient.invalidateQueries({ queryKey: ["conversations", user?.id] });
              }}
              size="icon"
              title="Refresh the conversation list"
              variant="ghost"
            >
              <RefreshCw aria-hidden="true" size={16} />
            </Button>
          </div>

          <label className="inbox-search">
            <Search aria-hidden="true" size={16} />
            <span className="sr-only">Search conversations by contact name</span>
            <input
              aria-label="Search conversations by contact name"
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search conversations"
              type="search"
              value={searchInput}
            />
          </label>

          <div aria-label="Conversation categories" className="inbox-categories" role="group">
            {inboxTabs.map(({ id, label, count }) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                aria-description={count === undefined ? undefined : `${count} conversations`}
                aria-pressed={category === id}
                onClick={() => setCategory(id)}
              >
                {label}
                {count !== undefined && (
                  <span aria-hidden="true" className="inbox-tab-count">{count.toLocaleString()}</span>
                )}
              </button>
            ))}
          </div>

          <div className="inbox-filters">
            <label className="form-field" htmlFor="inbox-status-filter">
              <span>Status</span>
              <Select
                id="inbox-status-filter"
                onValueChange={(value) => setStatus(value as ConversationStatus | "")}
                value={status}
              >
                {Object.entries(STATUS_LABELS)
                  .filter(([value]) => user?.role !== "AGENT" || value !== "UNASSIGNED")
                  .map(([value, label]) => (
                    <SelectItem key={value || "all"} value={value}>{label}</SelectItem>
                  ))}
              </Select>
            </label>
            {user?.role === "AGENT" ? (
              <div className="inbox-page-filter">
                <span>Facebook Pages</span>
                {agentInboxPages ? (
                  <AgentPagePicker
                    onDone={savePageSelection}
                    pages={agentInboxPages.items}
                    selectedPageIds={selectedPageIds}
                  />
                ) : agentInboxPagesQuery.isError ? (
                  <Button
                    onClick={() => void agentInboxPagesQuery.refetch()}
                    variant="outline"
                  >
                    Retry Page filters
                  </Button>
                ) : (
                  <span role="status">Loading assigned Pages…</span>
                )}
              </div>
            ) : (
              <label className="form-field" htmlFor="inbox-page-filter">
                <span>Facebook Page</span>
                <Select
                  disabled={pagesQuery.isPending || pagesQuery.isError}
                  id="inbox-page-filter"
                  onValueChange={(value) => setPageId(value)}
                  value={pageId}
                >
                  <SelectItem value="">All active Pages</SelectItem>
                  {pagesQuery.data?.map((page) => (
                    <SelectItem key={page.id} value={page.id}>{page.name}</SelectItem>
                  ))}
                </Select>
              </label>
            )}
          </div>

          {pagesQuery.isError && (
            <p className="inbox-inline-error" role="status">
              Page filters are unavailable. The conversation list can still be used.
            </p>
          )}
          {agentInboxPagesQuery.isError && user?.role === "AGENT" && (
            <p className="inbox-inline-error" role="status">
              Assigned Page filters could not be loaded. The inbox is showing all assigned Pages.
            </p>
          )}
          {pageSelectionMutation.isError && (
            <p className="inbox-inline-error" role="alert">
              Page selection could not be saved. Retry the selection.
            </p>
          )}

          {!isDemo && (
            <div className="inbox-filter-chips">
              <button type="button" className="inbox-filter-chip" aria-pressed={reviewOnly} onClick={toggleReviewFilter}>
                <span>Unverified replies · {reviewCount?.toLocaleString() ?? "…"}</span>
                {reviewOnly && <X size={14} aria-hidden="true" />}
              </button>
            </div>
          )}
          {reviewOnly && bulkReviewFeedback && <p role="status" className="inbox-bulk-feedback">{bulkReviewFeedback}</p>}
          <ScrollArea
            className="inbox-list-scroll"
            viewportRef={conversationViewportRef}
            viewportProps={{ role: "region", "aria-label": "Conversation list", tabIndex: 0 }}
          >
            {conversationsQuery.isPending ? (
              <ConversationSkeleton count={6} label="Loading conversations…" />
            ) : conversationsQuery.isError &&
              ([401, 403].includes(conversationListErrorStatus ?? 0) || conversationItems.length === 0) ? (
              <div className="inbox-state">
                <p className="inbox-state-title">
                  {conversationListErrorStatus === 401
                    ? "Your session has expired."
                    : conversationListErrorStatus === 403
                      ? "You do not have access to this inbox."
                      : conversationListErrorStatus === 429
                        ? "Inbox refresh paused. Convox will retry automatically."
                        : "Conversations could not be loaded."}
                </p>
                {conversationListErrorStatus === 401 ? (
                  <Button onClick={() => void returnToSignIn()} variant="outline">Sign in again</Button>
                ) : conversationListErrorStatus === 403 ? (
                  <p className="account-status-note">Ask an administrator to review your account access.</p>
                ) : (
                  <Button onClick={() => void conversationsQuery.refetch()} variant="outline">Retry</Button>
                )}
              </div>
            ) : conversationItems.length === 0 ? (
              <div className="inbox-state">
                <div className="inbox-state-icon" aria-hidden="true"><Inbox size={20} /></div>
                <p className="inbox-state-title">
                  {reviewOnly
                    ? "All Page replies verified ✓"
                    : search || status || pageId || selectedPageIds.length || unreadOnly || needsReplyOnly || (canFilterOverdue && overdueOnly)
                    ? "No conversations match these filters."
                    : user?.role === "AGENT" && agentInboxPages?.items.length === 0
                      ? "No Pages are assigned to this account."
                      : user?.role === "AGENT"
                        ? "No assigned conversations yet."
                        : "No conversations are available yet."}
                </p>
                {user?.role === "AGENT" && agentInboxPages?.items.length === 0 && !search && !status && !pageId && (
                  <p className="account-status-note">Ask an administrator to assign one or more Facebook Pages to your account.</p>
                )}
              </div>
            ) : (
              <>
                <ul className="inbox-conversation-list">
                  {conversationItems.map((item) => (
                    <li key={item.id} className={reviewOnly ? `inbox-review-row${leavingReviewIds.includes(item.id) ? " is-leaving" : ""}` : undefined}>
                      {reviewOnly && item.replyReviewMessageId && (
                        <input type="checkbox" aria-label={`Select reply from ${item.contact.displayName || "Facebook contact"}`}
                          checked={Boolean(reviewSelection[item.id])} disabled={bulkReview.isPending || selectAllReview.isPending}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setReviewSelection((current) => {
                              const next = { ...current };
                              if (checked) next[item.id] = item.replyReviewMessageId!;
                              else delete next[item.id];
                              return next;
                            });
                          }}
                        />
                      )}
                      <button
                        aria-current={conversationId === item.id ? "true" : undefined}
                        className={`inbox-conversation${conversationId === item.id ? " is-selected" : ""}${item.isUnread ? " is-unread" : ""}`}
                        data-page-color={pageColorIndex(item.pageId)}
                        onClick={(event) => {
                          event.currentTarget.scrollIntoView({ block: "nearest" });
                          selectConversation(item.id);
                        }}
                        ref={lastSelectedConversationIdRef.current === item.id ? selectedConversationButtonRef : undefined}
                        type="button"
                      >
                        <span className="inbox-contact-avatar" aria-hidden="true">
                          {contactInitials(item.contact.displayName)}
                        </span>
                        <span className="inbox-conversation-body">
                          <span className="inbox-conversation-topline">
                            <strong>{item.contact.displayName || "Facebook contact"}</strong>
                            <time
                              dateTime={item.lastMessageAt ?? item.updatedAt}
                              title={formatTime(item.lastMessageAt ?? item.updatedAt)}
                            >
                              {formatInboxTime(item.lastMessageAt ?? item.updatedAt)}
                            </time>
                          </span>
                          <span className="inbox-conversation-snippet">
                            <span className="inbox-conversation-preview">{previewFor(item)}</span>
                            {item.isUnread && (
                              <span className="inbox-unread-marker">
                                <span className="sr-only">Unread conversation</span>
                              </span>
                            )}
                          </span>
                          <span className="inbox-conversation-meta">
                            {showPageName && (
                              <span className="inbox-conversation-page" title={`Facebook Page: ${item.page.name}`}>
                                {item.page.name}
                              </span>
                            )}
                            {reviewOnly && item.replyReviewVerdict && (
                              <span className="inbox-review-hint">{item.replyReviewVerdict === "likely_human" ? "Likely human" : "Unknown"}</span>
                            )}
                            {item.isReplyOverdue ? (
                              <span className="status-pill status-pill--unread">Reply overdue</span>
                            ) : needsReply(item) ? (
                              <span className="status-pill status-pill--needs-reply">Needs reply</span>
                            ) : (
                              <span className={STATUS_CLASSES[item.status]}>{STATUS_LABELS[item.status]}</span>
                            )}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {conversationsQuery.isError && !isConversationPaginationError && (
                  <p className="inbox-inline-error" role="status">
                    Refresh failed. Showing the conversations already loaded.
                  </p>
                )}
                {conversationsQuery.isFetchingNextPage ? (
                  <ConversationSkeleton count={2} label="Loading more conversations…" />
                ) : isConversationPaginationError ? (
                  <>
                    <p className="inbox-inline-error" role="alert">More conversations could not be loaded.</p>
                    <Button
                      className="inbox-load-more"
                      onClick={() => void fetchNextConversationPage({ cancelRefetch: false })}
                      variant="outline"
                    >
                      Retry loading conversations
                    </Button>
                  </>
                ) : hasNextConversationPage && (
                  <div ref={nextConversationPageRef} aria-hidden="true" style={{ height: 1 }} />
                )}
              </>
            )}
          </ScrollArea>
          {reviewOnly && Boolean(reviewCount || Object.keys(reviewSelection).length) && (
            <div className="inbox-review-bulk-bar" aria-label="Bulk review actions">
              <span role="status">{Object.keys(reviewSelection).length} selected</span>
              <Button size="small" variant="ghost" disabled={!reviewCount || bulkReview.isPending || selectAllReview.isPending}
                onClick={() => {
                  if ((reviewCount ?? 0) > 25 && !window.confirm(`Select all ${reviewCount} replies in this view?`)) return;
                  selectAllReview.mutate(reviewSelectionScope);
                }}>
                {selectAllReview.isPending ? "Selecting…" : `Select all ${reviewCount ?? 0} in this view`}
              </Button>
              {Object.keys(reviewSelection).length > 0 && <>
                <Button size="small" variant="outline" disabled={bulkReview.isPending || selectAllReview.isPending} onClick={() => bulkReview.mutate("human")}>Mark as human</Button>
                <Button size="small" variant="outline" disabled={bulkReview.isPending || selectAllReview.isPending} onClick={() => bulkReview.mutate("automated")}>Mark as automated</Button>
                <Button size="small" variant="ghost" disabled={bulkReview.isPending || selectAllReview.isPending} onClick={() => setReviewSelection({})}>Clear</Button>
              </>}
            </div>
          )}
        </Card>

        <Card className="inbox-thread-pane" as="section" aria-label="Selected conversation">
          <div
            aria-label="Selected conversation details and history"
            className="inbox-thread-focus-target"
            ref={threadPaneRef}
            role="region"
            tabIndex={-1}
          >
          {!conversationId ? (
            <div className="inbox-thread-empty">
              <div className="inbox-state-icon" aria-hidden="true"><Inbox size={22} /></div>
              <h2>Select a conversation</h2>
              <p>Choose a conversation to read its stored message history.</p>
            </div>
          ) : conversationQuery.isPending ? (
            <div className="inbox-thread-empty" role="status">
              <span className="loading-dot" aria-hidden="true" />
              <p>Loading conversation…</p>
            </div>
          ) : conversationQuery.isError ? (
            <div className="inbox-thread-error" role="alert">
              <Button
                className="inbox-mobile-back"
                onClick={() => navigate(inboxLocation("/inbox"))}
                variant="ghost"
              >
                <ArrowLeft aria-hidden="true" size={16} /> Back to conversations
              </Button>
              <p className="inbox-state-title">
                {conversationDetailErrorStatus === 401
                  ? "Your session has expired."
                  : conversationDetailErrorStatus === 403
                    ? "You no longer have access to this conversation."
                        : conversationDetailErrorStatus === 404 || conversationDetailErrorStatus === 400
                      ? "This conversation is no longer available."
                      : "This conversation could not be loaded."}
              </p>
              {conversationDetailErrorStatus === 401 ? (
                <Button onClick={() => void returnToSignIn()} variant="outline">Sign in again</Button>
              ) : conversationDetailErrorStatus === 403 || conversationDetailErrorStatus === 404 || conversationDetailErrorStatus === 400 ? (
                <Button onClick={() => navigate(inboxLocation("/inbox"))} variant="outline">Back to inbox</Button>
              ) : (
                <Button onClick={() => void conversationQuery.refetch()} variant="outline">Retry</Button>
              )}
            </div>
          ) : conversation ? (
            <>
              <header className="inbox-thread-header">
                <Button
                  aria-label="Back to conversations"
                  className="inbox-mobile-back inbox-thread-header__back"
                  size="icon"
                  onClick={() => navigate(inboxLocation("/inbox"))}
                  variant="ghost"
                >
                  <ArrowLeft aria-hidden="true" size={19} />
                </Button>
                <div className="inbox-thread-contact">
                  <span className="inbox-contact-avatar" aria-hidden="true">
                    {contactInitials(conversation.contact.displayName)}
                  </span>
                  <div>
                    <h2>{conversation.contact.displayName || "Facebook contact"}</h2>
                    <p>via {conversation.page.name}</p>
                  </div>
                </div>
                <div className="inbox-thread-header__status">
                  {(["ASSIGNED", "IN_PROGRESS", "WAITING_CUSTOMER"] as ConversationStatus[]).includes(conversation.status) && (
                    <Button
                      disabled={isDemo || statusMutation.isPending || isThreadAccessRevoked}
                      onClick={() => {
                        setThreadActionFeedback(null);
                        if (needsReply(conversation)) {
                          setResolutionOutcome(undefined);
                          setStatusConfirmation({ conversationId: conversation.id, status: "RESOLVED" });
                        } else {
                          statusMutation.mutate({ conversationId: conversation.id, status: "RESOLVED" });
                        }
                      }}
                      variant="outline"
                    >
                      Resolve
                    </Button>
                  )}
                  {isSupervisor && (conversation.status === "RESOLVED" || conversation.status === "CLOSED") && (
                    <Button
                      disabled={isDemo || statusMutation.isPending}
                      onClick={() => {
                        setThreadActionFeedback(null);
                        statusMutation.mutate({ conversationId: conversation.id, status: "UNASSIGNED" });
                      }}
                      variant="outline"
                    >
                      Reopen
                    </Button>
                  )}
                  {conversation.status === "RESOLVED" && isSupervisor && (
                    <Button
                      disabled={isDemo || statusMutation.isPending}
                      onClick={() => {
                        setThreadActionFeedback(null);
                        setStatusConfirmation({ conversationId: conversation.id, status: "CLOSED" });
                      }}
                      variant="outline"
                    >
                      Close conversation
                    </Button>
                  )}
                  {statusConfirmation?.conversationId === conversation.id && (
                    <dialog
                      aria-labelledby="conversation-status-title"
                      aria-describedby="conversation-status-description"
                      className="account-editor-dialog"
                      ref={statusDialogRef}
                      onCancel={() => setStatusConfirmation(null)}
                    >
                      <div className="account-editor-content">
                        <header className="account-editor-heading">
                          <h2 id="conversation-status-title">
                            {statusConfirmation.status === "RESOLVED" ? "Resolve this inquiry?" : "Close this conversation?"}
                          </h2>
                          <p className="account-settings-description" id="conversation-status-description">
                            {statusConfirmation.status === "RESOLVED"
                              ? "This inquiry is awaiting a reply. Choose why you’re resolving it. It will leave the reply queue and free the agent’s routing slot."
                              : "Replies on this thread will stay disabled until a supervisor reopens it. A new customer message can start a new conversation."}
                          </p>
                        </header>
                        {statusConfirmation.status === "RESOLVED" && (
                          <fieldset className="conversation-outcomes">
                            <legend>Outcome</legend>
                            {CONVERSATION_OUTCOMES.map((outcome) => (
                              <label key={outcome}>
                                <input
                                  checked={resolutionOutcome === outcome}
                                  name="conversation-outcome"
                                  onChange={() => setResolutionOutcome(outcome)}
                                  type="radio"
                                />
                                {outcome}
                              </label>
                            ))}
                          </fieldset>
                        )}
                        <div className="account-editor-actions">
                          <Button onClick={() => setStatusConfirmation(null)} variant="outline">Cancel</Button>
                          <Button
                            disabled={statusMutation.isPending || (statusConfirmation.status === "RESOLVED" && !resolutionOutcome)}
                            onClick={() => {
                              statusMutation.mutate({
                                ...statusConfirmation,
                                outcome: statusConfirmation.status === "RESOLVED" ? resolutionOutcome : undefined,
                              });
                              setStatusConfirmation(null);
                            }}
                          >
                            {statusConfirmation.status === "RESOLVED" ? "Resolve inquiry" : "Close conversation"}
                          </Button>
                        </div>
                      </div>
                    </dialog>
                  )}
                </div>
                <Button
                  aria-label="Refresh conversation"
                  className="inbox-thread-header__refresh"
                  disabled={conversationQuery.isRefetching || messagesQuery.isRefetching}
                  onClick={() => {
                    void conversationQuery.refetch();
                    void messagesQuery.refetch();
                    if (!isDemo && !isThreadAccessRevoked) void replyEligibilityQuery.refetch();
                  }}
                  size="icon"
                  title="Reload conversation from Convox"
                  variant="ghost"
                >
                  <RefreshCw aria-hidden="true" size={17} />
                </Button>
                <div className="inbox-thread-context">
                <div className="inbox-thread-summary">
                  {["WAITING_CUSTOMER", "RESOLVED", "CLOSED"].includes(conversation.status) && (
                    <span className={STATUS_CLASSES[conversation.status]}>{STATUS_LABELS[conversation.status]}</span>
                  )}
                  {needsReply(conversation) && (
                    newestUnverifiedReply && !isDemo && !isThreadAccessRevoked ? (
                      <button type="button" className="status-pill status-pill--needs-reply inbox-review-badge"
                        aria-controls={`reply-review-${newestUnverifiedReply.id}`}
                        title="Jump to the reply that needs review"
                        onClick={() => {
                          const group = document.getElementById(`reply-review-${newestUnverifiedReply.id}`);
                          group?.scrollIntoView({ block: "nearest" });
                          group?.querySelector("button")?.focus({ preventScroll: true });
                        }}>
                        Page replied · unverified
                      </button>
                    ) : <span className="status-pill status-pill--needs-reply">Needs reply</span>
                  )}
                  {conversation.isReplyOverdue && (
                    <span className="status-pill status-pill--unread">Reply overdue</span>
                  )}
                  {conversation.replyDeadlineAt && needsReply(conversation) && (
                    <span>Reply due {formatTime(conversation.replyDeadlineAt)}</span>
                  )}
                  {conversation.lastInboundAt && conversation.status === "WAITING_CUSTOMER" && (
                    <span>Waiting since {formatTime(conversation.lastInboundAt)}</span>
                  )}
                  {replyWindow && <span title={`Ends ${formatTime(replyWindow.endsAt)}`}>{replyWindow.text}</span>}
                </div>
                  {isSupervisor && !isDemo && (
                  <div className="inbox-thread-actions__assignment">
                    {pageAgentMembershipsQuery.isError ? (
                      <p className="inbox-thread-actions__hint" role="status">
                        Page agents could not be loaded. Assignment is unavailable.
                      </p>
                    ) : (
                      <>
                        <label className="inbox-thread-assign" htmlFor="inbox-thread-assign-agent">
                          <span>Assign to</span>
                          <Select
                            aria-label="Assign conversation to agent"
                            disabled={pageAgentMembershipsQuery.isPending || assignmentMutation.isPending}
                            id="inbox-thread-assign-agent"
                            onValueChange={(value) => setAssignmentSelection({
                              key: conversation.id,
                              value,
                            })}
                            value={selectedAssignmentId}
                          >
                            <SelectItem value="">Unassigned</SelectItem>
                            {conversation.assignedAgentId &&
                              !pageAgentMembershipsQuery.data?.some(
                                (membership) => membership.agentId === conversation.assignedAgentId && membership.isEnabled && membership.agent.user.isActive,
                              ) && (
                                <SelectItem value={conversation.assignedAgentId}>
                                  <span className="inbox-assignee-name"><span className="inbox-assignee-avatar" aria-hidden="true">{contactInitials(conversation.assignedAgent?.fullName ?? null)}</span>{conversation.assignedAgent?.fullName || "Agent"}</span>
                                </SelectItem>
                              )}
                            {(pageAgentMembershipsQuery.data ?? [])
                              .filter((membership) => membership.isEnabled && membership.agent.user.isActive)
                              .map((membership) => {
                                const agent = membership.agent.user;
                                const name =
                                  agent.fullName?.trim() ||
                                  [agent.firstName, agent.lastName].filter(Boolean).join(" ") ||
                                  "Agent";
                                return (
                                  <SelectItem key={membership.agentId} value={membership.agentId}>
                                    <span className="inbox-assignee-name"><span className="inbox-assignee-avatar" aria-hidden="true">{contactInitials(name)}</span>{name}</span>
                                  </SelectItem>
                                );
                              })}
                          </Select>
                        </label>
                        <Button
                          aria-label="Assign conversation"
                          disabled={pageAgentMembershipsQuery.isPending || assignmentMutation.isPending ||
                            !selectedAssignmentId || selectedAssignmentId === conversation.assignedAgentId}
                          onClick={() => {
                            if (!selectedAssignmentId) return;
                            setThreadActionFeedback(null);
                            assignmentMutation.mutate({ conversationId: conversation.id, agentId: selectedAssignmentId });
                          }}
                          variant="outline"
                        >
                          {assignmentMutation.isPending ? "Assigning…" : "Assign"}
                        </Button>
                      </>
                    )}
                  </div>
                  )}
                </div>
              </header>
              {manualAssignments.length > 0 && (
                <details className="inbox-assignment-history">
                  <summary>Recent manual assignments</summary>
                  <ol>
                    {manualAssignments.map((assignment) => (
                      <li key={assignment.id}>
                        <strong>{assignment.assignedBy?.fullName || "Convox user"}</strong>
                        {assignment.fromAgentId ? (
                          <> reassigned the conversation from <strong>{assignment.fromAgent?.fullName || "Agent"}</strong> to </>
                        ) : " assigned the conversation to "}
                        <strong>{assignment.toAgent.fullName || "Agent"}</strong>
                        {" · "}<time dateTime={assignment.createdAt}>{formatTime(assignment.createdAt)}</time>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
              <p className="sr-only" role="status">{replyReviewAnnouncement}</p>
              {threadActionFeedback?.conversationId === conversation.id && (
                <p
                  className={threadActionFeedback.kind === "error" ? "inbox-inline-error" : "inbox-thread-action-notice"}
                  role={threadActionFeedback.kind === "error" ? "alert" : "status"}
                >
                  {threadActionFeedback.message}
                </p>
              )}

              {messagesQuery.hasNextPage && (
                <div className="inbox-history-toolbar">
                  <Button
                    disabled={messagesQuery.isFetching}
                    onClick={() => loadOlderMessages()}
                    size="small"
                    variant="outline"
                  >
                    {messagesQuery.isFetchingNextPage ? "Loading older…" : "Load older messages"}
                  </Button>
                </div>
              )}
              {isMarkReadError && !isDemo && (
                <p className="inbox-inline-error" role="alert">
                  Messages could not be marked as read.
                  <Button
                    onClick={() => {
                      if (!user?.id || !conversationId) return;
                      const markerKey = `${user.id}:${conversationId}:${timelineMessages.at(-1)?.id ?? "empty"}`;
                      readMarkerKeyRef.current = markerKey;
                      markRead({ conversationId, markerKey });
                    }}
                    size="small"
                    variant="outline"
                  >
                    Retry
                  </Button>
                </p>
              )}

              <ScrollArea
                className="inbox-message-list"
                viewportRef={messageListRef}
                viewportProps={{
                  role: "region", "aria-label": "Conversation message history", tabIndex: 0,
                  onScroll: ({ currentTarget }) => {
                    if (currentTarget.scrollTop <= 120 && !messagesQuery.isFetchNextPageError) {
                      loadOlderMessages();
                    }
                  },
                }}
              >
                {messagesQuery.isPending ? (
                  <div className="inbox-state" role="status">
                    <span className="loading-dot" aria-hidden="true" />
                    <p>Loading message history…</p>
                  </div>
                ) : messagesQuery.isError &&
                  ([400, 401, 403, 404].includes(messageHistoryErrorStatus ?? 0) || !messagesQuery.data) ? (
                  <div className="inbox-state" role="alert">
                    <p className="inbox-state-title">
                      {messageHistoryErrorStatus === 401
                        ? "Your session has expired."
                        : messageHistoryErrorStatus === 403
                          ? "You no longer have access to this conversation’s history."
                          : messageHistoryErrorStatus === 404 || messageHistoryErrorStatus === 400
                            ? "This conversation’s history is no longer available."
                            : "Message history could not be loaded."}
                    </p>
                    {messageHistoryErrorStatus === 401 ? (
                      <Button onClick={() => void returnToSignIn()} variant="outline">Sign in again</Button>
                    ) : messageHistoryErrorStatus === 403 || messageHistoryErrorStatus === 404 || messageHistoryErrorStatus === 400 ? (
                      <Button onClick={() => navigate(inboxLocation("/inbox"))} variant="outline">Back to inbox</Button>
                    ) : (
                      <Button onClick={() => void messagesQuery.refetch()} variant="outline">Retry</Button>
                    )}
                  </div>
                ) : timelineMessages.length === 0 ? (
                  <div className="inbox-state">
                    <p className="inbox-state-title">No messages in the available history.</p>
                    <p className="account-status-note">
                      This conversation has no stored messages inside its configured history window.
                    </p>
                  </div>
                ) : (
                  <ol className="inbox-message-list-items">
                    {timelineMessages.map((message, index) => {
                      const note = metaSystemNote(message);
                      const previous = timelineMessages[index - 1];
                      const startsDay = !previous || new Date(previous.sentAt).toDateString() !== new Date(message.sentAt).toDateString();
                      const divider = startsDay && <li className="inbox-message-day">{messageDayLabel(message.sentAt)}</li>;

                      const automationReason = message.replyClassification?.classificationSource === "rule"
                        ? message.replyClassification.classificationReasons.map((code) => AUTOMATION_REASON_LABELS[code]).find(Boolean)
                        : undefined;
                      const automationReasonId = `automation-reason-${message.id}`;
                      const isPendingReview = message.id === newestUnverifiedReply?.id && !isDemo && !isThreadAccessRevoked;
                      const canUndoReview = undoReply?.conversationId === conversation.id && undoReply.messageId === message.id;
                      const templateNameBlank = message.replyClassification?.classificationReasons.includes("UNFILLED_GREETING_PLACEHOLDER");

                      if (note) {
                        return (
                          <Fragment key={message.id}>
                            {divider}
                            <li className="inbox-system-note">
                              <span>{note.replace(/\.$/, "")}</span>{" · "}
                              <time dateTime={message.sentAt} title={formatTime(message.sentAt)}>{messageTimeFormatter.format(new Date(message.sentAt))}</time>
                            </li>
                          </Fragment>
                        );
                      }
                      return (
                        <Fragment key={message.id}>
                          {divider}
                          <li
                            className={`inbox-message${message.direction === "OUTBOUND" ? " is-outbound" : " is-inbound"}`}
                          >
                            {message.direction === "INBOUND" && (
                              <span aria-hidden="true" className="inbox-message-avatar">
                                {contactInitials(conversation.contact.displayName)}
                              </span>
                            )}
                            <div className="inbox-message-content">
                              <MessageBody
                                metadata={demoRoleControls ? null : message.metadata}
                                messageType={message.messageType}
                                sender={message.senderType === "AGENT" ? undefined : messageSender(message)}
                                unverified={message.senderType === "PAGE" && ["unverified", "unknown", "likely_human"].includes(message.replyOrigin ?? "")}
                                text={message.content}
                                fallback={messageFallback(message)}
                                onExpand={openAttachment}
                              />
                              {message.senderType === "AGENT" && (
                                <p className="inbox-sender-attribution">Sent by <strong>{messageSender(message)}</strong></p>
                              )}
                              <div className="inbox-message-reply-evidence">
                                <time dateTime={message.sentAt} title={formatTime(message.sentAt)}>{messageTimeFormatter.format(new Date(message.sentAt))}</time>
                                {message.replyOrigin === "automated" && <>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={automationReason ? "inbox-automation-reason" : undefined}
                                    tabIndex={automationReason ? 0 : undefined}
                                    aria-describedby={automationReason ? automationReasonId : undefined}
                                  >
                                    {message.replyClassification?.classificationSource === "agent"
                                      ? `Automated · confirmed${message.replyClassification.classifiedByName ? ` by ${message.replyClassification.classifiedByName}` : ""}${message.replyClassification.classifiedAt ? ` · ${messageTimeFormatter.format(new Date(message.replyClassification.classifiedAt))}` : ""}`
                                      : "Automated (auto-detected)"}
                                    {automationReason && (
                                      <span className="inbox-automation-tooltip" id={automationReasonId} role="tooltip">{automationReason}</span>
                                    )}
                                  </span>
                                </>}
                                {message.replyOrigin === "automated" && !isDemo && !isThreadAccessRevoked && !canUndoReview && <>
                                  <span aria-hidden="true">·</span>
                                  <button type="button" className="inbox-automation-override" disabled={decidingReply}
                                    onClick={() => decideReply({ conversationId: conversation.id, messageId: message.id, decision: "human" })}>
                                    Not automated?
                                  </button>
                                </>}
                                {message.echoDiagnostics && <details className="inbox-echo-diagnostic">
                                  <summary>Echo details</summary>
                                  <span>App ID {message.echoDiagnostics.appId ?? "unavailable"}</span>
                                </details>}
                                {message.replyOrigin === "human" && message.senderType === "PAGE" && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>Human · confirmed{message.replyClassification?.classifiedByName ? ` by ${message.replyClassification.classifiedByName}` : ""}{message.replyClassification?.classifiedAt ? ` · ${messageTimeFormatter.format(new Date(message.replyClassification.classifiedAt))}` : ""}</span>
                                  </>
                                )}
                                {canUndoReview && (message.replyOrigin === "human" || message.replyOrigin === "automated") && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <button type="button" className="inbox-automation-override" disabled={decidingReply}
                                      onClick={() => decideReply({ ...undoReply, decision: "undo" })}>Undo</button>
                                  </>
                                )}
                              </div>
                              {isPendingReview && (
                                <div id={`reply-review-${message.id}`} role="group" aria-label="Who sent this?"
                                  className="inbox-reply-review">
                                  <span>Who sent this?</span>
                                  <div className="inbox-reply-review-options">
                                    <div className="inbox-reply-option">
                                      <Button type="button" size="small" variant="outline"
                                        className={`inbox-reply-choice${message.replyOrigin === "likely_human" ? " is-suggested" : ""}`}
                                        aria-describedby={`reply-human-help-${message.id}`}
                                        aria-keyshortcuts="H Alt+Shift+H"
                                        disabled={decidingReply}
                                        onClick={() => decideReply({ conversationId: conversation.id, messageId: message.id, decision: "human" })}>
                                        Human reply
                                      </Button>
                                      <span className="inbox-reply-option-tooltip" role="tooltip" id={`reply-human-help-${message.id}`}>Marks the customer as answered and clears Reply overdue.</span>
                                    </div>
                                    <div className="inbox-reply-option">
                                      <Button type="button" size="small" variant="outline" className="inbox-reply-choice"
                                        aria-describedby={`reply-automated-help-${message.id}`}
                                        aria-keyshortcuts="A Alt+Shift+A"
                                        disabled={decidingReply}
                                        onClick={() => decideReply({ conversationId: conversation.id, messageId: message.id, decision: "automated" })}>
                                        Automated
                                      </Button>
                                      <span className="inbox-reply-option-tooltip" role="tooltip" id={`reply-automated-help-${message.id}`}>The customer is still waiting and the deadline keeps running.</span>
                                    </div>
                                  </div>
                                  {templateNameBlank && <span className="inbox-reply-template-hint"><Info aria-hidden="true" size={12} /> Template · name blank</span>}
                                </div>
                              )}
                            </div>
                          </li>
                        </Fragment>
                      );
                    })}
                  </ol>
                )}
              </ScrollArea>
              {messagesQuery.isFetchNextPageError && (
                <p className="inbox-inline-error" role="alert">
                  Older messages could not be loaded. Try loading them again.
                </p>
              )}
              {messagesQuery.isError && messagesQuery.data && (
                <p className="inbox-inline-error" role="status">
                  History refresh failed. Showing the messages already loaded.
                </p>
              )}
              {user?.role === "AGENT" && isThreadAccessRevoked ? (
                <p className="inbox-inline-error" role="alert">
                  Access to this conversation was revoked. Your draft remains saved for this conversation.
                </p>
              ) : (
                <ReplyComposer
                  key={conversation.id}
                  draft={draft}
                  eligibility={composerEligibility}
                  pageId={conversation.page.id}
                  selectedFile={selectedFile}
                  onDraftChange={updateDraft}
                  onFileChange={updateAttachment}
                  onRetry={
                    activeAttempt?.status === "FAILED" || activeAttempt?.status === "UNKNOWN"
                      ? (humanAgentConfirmed) => retryOrCheckAttempt(humanAgentConfirmed)
                      : undefined
                  }
                  onSend={(text, file, humanAgentConfirmed) =>
                    sendDraft(text, file, humanAgentConfirmed)
                  }
                  sendBlocked={canResubmitMissingAttempt}
                  status={composerStatus}
                  statusMessage={composerStatusMessage}
                />
              )}
              {sendSetupError && (
                <p className="inbox-inline-error" role="alert">{sendSetupError}</p>
              )}
            </>
          ) : null}
          </div>
        </Card>
      </div>
      {viewingAttachment && (
        <Lightbox
          index={mediaGallery.findIndex((item) => item.url === viewingAttachment.url)}
          gallery={mediaGallery}
          onIndexChange={(index) => openAttachment(mediaGallery[index])}
          onClose={() => setMediaViewer(null)}
          loadOlder={messagesQuery.hasNextPage ? () => loadOlderMessages() : undefined}
          loadingOlder={messagesQuery.isFetchingNextPage}
        />
      )}
    </div>
  );
}
