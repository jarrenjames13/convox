import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ArrowLeft, Inbox, Search } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ApiError,
  assignConversation,
  changeConversationStatus,
  getConversationMessageAttempt,
  getConversationReplyEligibility,
  getConversation,
  getFacebookPages,
  getAccessToken,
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
import type {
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
    items: pageListFixture.map((page) => ({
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
  if (message.content?.trim()) return message.content;
  switch (message.messageType) {
    case "IMAGE":
      return "Sent a photo";
    case "VIDEO":
      return "Sent a video";
    case "AUDIO":
      return "Sent an audio message";
    case "FILE":
      return "Sent a file";
    case "STICKER":
      return "Sent a sticker";
    default:
      return "Message preview unavailable";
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

function messageSender(message: ConversationMessageResponseDto) {
  switch (message.senderType) {
    case "CUSTOMER":
      return "Customer";
    case "AGENT":
      return "Agent";
    case "PAGE":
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
  const { user, isDemo, signOut } = useSession();
  const queryClient = useQueryClient();
  const canFilterOverdue = user?.role === "ADMIN" || user?.role === "SUPER_ADMIN";
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ConversationStatus | "">("");
  const [pageId, setPageId] = useState("");
  const [assignmentSelection, setAssignmentSelection] =
    useState<KeyedValue<string>>({ key: null, value: "" });
  const [threadActionFeedback, setThreadActionFeedback] = useState<{
    conversationId: string;
    kind: "notice" | "error";
    message: string;
  } | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [needsReplyOnly, setNeedsReplyOnly] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);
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
  const [revokedThreadKey, setRevokedThreadKey] = useState<string | null>(null);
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
  const isRealtimeConnected = Boolean(
    activeThreadKey &&
      realtimeState.key === activeThreadKey &&
      realtimeState.value,
  );
  const isThreadAccessRevoked = Boolean(
    activeThreadKey && revokedThreadKey === activeThreadKey,
  );
  const draft = activeStorageKey
    ? draftState.key === activeStorageKey
      ? draftState.value
      : readDraft(activeStorageKey)
    : "";
  const activeAttempt = activeStorageKey
    ? attemptState.key === activeStorageKey
      ? attemptState.value
      : readStoredAttempt(activeStorageKey)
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
      writeDraft(activeStorageKey, value);
    },
    [activeStorageKey],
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
      setDraftState({ key: activeStorageKey, value: readDraft(activeStorageKey) });
    }
    if (attemptState.key !== activeStorageKey) {
      setAttemptState({
        key: activeStorageKey,
        value: readStoredAttempt(activeStorageKey),
      });
    }
  }, [activeStorageKey, attemptState.key, attachmentState.key, draftState.key]);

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
    if (!canFilterOverdue && overdueOnly) setOverdueOnly(false);
  }, [canFilterOverdue, overdueOnly]);

  const pagesQuery = useQuery({
    queryKey: ["facebook-pages", user?.id, isDemo],
    queryFn: (): Promise<FacebookPageListResponseDto> =>
      isDemo ? Promise.resolve(pageListFixture) : getFacebookPages(),
    enabled: Boolean(user && (isDemo || user.role !== "AGENT")),
  });

  const agentInboxPagesQuery = useQuery({
    queryKey: ["agent-inbox-pages", user?.id],
    queryFn: getMyInboxPages,
    enabled: Boolean(user && user.role === "AGENT" && !isDemo),
    refetchInterval: isRealtimeConnected ? false : 30_000,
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

  const conversationsQuery = useInfiniteQuery({
    queryKey: [
      "conversations",
      user?.id,
      isDemo,
      search,
      status,
      pageId,
      selectedPageIds,
      unreadOnly,
      needsReplyOnly,
      canFilterOverdue && overdueOnly,
    ],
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
            ...(search ? { search } : {}),
            ...(status ? { status } : {}),
            ...(user?.role === "AGENT" && selectedPageIds.length
              ? { pageIds: selectedPageIds }
              : {}),
            ...(user?.role !== "AGENT" && pageId ? { pageId } : {}),
            ...(unreadOnly ? { unreadOnly: true } : {}),
            ...(needsReplyOnly ? { needsReplyOnly: true } : {}),
            ...(canFilterOverdue && overdueOnly ? { overdueOnly: true } : {}),
            page: pageParam,
            limit: PAGE_SIZE,
          }),
    enabled: Boolean(user && canLoadAgentInbox),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page * lastPage.limit < lastPage.total
        ? lastPage.page + 1
        : undefined,
    refetchInterval:
      user && !isDemo && !isRealtimeConnected ? 15_000 : false,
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
    refetchInterval: (query) => {
      const currentStatus =
        query.state.data?.attempt.status ?? activeAttempt?.status;
      if (currentStatus === "PENDING") return isRealtimeConnected ? 1_500 : 5_000;
      if (currentStatus === "UNKNOWN") return isRealtimeConnected ? 5_000 : 10_000;
      return false;
    },
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (!user?.id || !conversationId || isDemo || !activeThreadKey) return;
    let disposed = false;
    let cleanupSocket: (() => void) | null = null;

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
      void queryClient.invalidateQueries({
        queryKey: ["conversations", user.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["agent-inbox-pages", user.id],
      });
    };

    void import("../lib/realtime")
      .then(({ createRealtimeClient }) => {
        if (disposed) return;
        const socket = createRealtimeClient(getAccessToken);

        const onConnect = () => {
          if (disposed) return;
          setRealtimeState({ key: activeThreadKey, value: true });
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
          if (!disposed) setRealtimeState({ key: activeThreadKey, value: false });
        };

        const onConnectError = () => {
          if (!disposed) setRealtimeState({ key: activeThreadKey, value: false });
        };

        const onConversationEvent = (payload: unknown) => {
          if (typeof payload !== "object" || payload === null) return;
          const event = payload as {
            conversationId?: unknown;
            assignedAgentId?: unknown;
            previousAgentId?: unknown;
          };
          if (event.conversationId !== conversationId) return;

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
        socket.on("connect_error", onConnectError);
        socket.on("conversation.assigned", onConversationEvent);
        socket.on("conversation.reassigned", onConversationEvent);
        socket.on("conversation.status_changed", onConversationEvent);
        socket.on("message.received", onConversationEvent);
        socket.on("message.sent", onConversationEvent);
        socket.connect();

        cleanupSocket = () => {
          socket.off("connect", onConnect);
          socket.off("disconnect", onDisconnect);
          socket.off("connect_error", onConnectError);
          socket.off("conversation.assigned", onConversationEvent);
          socket.off("conversation.reassigned", onConversationEvent);
          socket.off("conversation.status_changed", onConversationEvent);
          socket.off("message.received", onConversationEvent);
          socket.off("message.sent", onConversationEvent);
          if (socket.connected) socket.emit("conversation.leave", { conversationId });
          socket.disconnect();
        };
      })
      .catch(() => {
        if (!disposed) setRealtimeState({ key: activeThreadKey, value: false });
      });

    return () => {
      disposed = true;
      cleanupSocket?.();
      setRealtimeState((current) =>
        current.key === activeThreadKey
          ? { key: activeThreadKey, value: false }
          : current,
      );
    };
  }, [activeThreadKey, conversationId, isDemo, queryClient, user?.id, user?.role]);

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

  const statusMutation = useMutation({
    mutationFn: ({ conversationId: targetId, status: nextStatus }: {
      conversationId: string;
      status: ConversationStatus;
    }) => changeConversationStatus(targetId, { status: nextStatus }),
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

  function sendDraft(
    text: string,
    file: File | null = selectedFile,
    humanAgentConfirmed = false,
  ) {
    if (!user?.id || !conversationId || !activeStorageKey || isDemo) return;
    if (
      sendMessageMutation.isPending ||
      activeAttempt?.status === "PENDING" ||
      activeAttempt?.status === "UNKNOWN"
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
      requestId = createRequestId();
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
    if (activeAttempt.status === "UNKNOWN") {
      void messageAttemptQuery.refetch();
      return;
    }
    if (activeAttempt.status === "FAILED") {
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
      );
    }
  }

  const conversationItems =
    conversationsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const conversationTotal = conversationsQuery.data?.pages[0]?.total ?? 0;
  const conversation = conversationQuery.data;
  const eligibility: ConversationReplyEligibilityResponseDto = isDemo
    ? {
        allowed: false,
        reason: "Replies are disabled in sample data.",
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
  const composerStatus = toReplyStatus(activeAttempt?.status);
  const composerStatusMessage =
    activeAttempt?.statusMessage ??
    (messageAttemptQuery.isError && activeAttempt?.status === "UNKNOWN"
      ? "The status check failed. Select Check status to try again."
      : null);
  const timelineMessages = useMemo(
    () =>
      (messagesQuery.data?.pages.flatMap((page) => page.items) ?? []).sort(
        (first, second) =>
          Date.parse(first.sentAt) - Date.parse(second.sentAt) ||
          first.id.localeCompare(second.id),
      ),
    [messagesQuery.data],
  );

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
    if (!window.matchMedia("(max-width: 760px)").matches) return;
    if (conversationId && previousId !== conversationId) {
      threadPaneRef.current?.focus();
    } else if (!conversationId && previousId) {
      (selectedConversationButtonRef.current ?? listHeadingRef.current)?.focus();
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
    navigate(`/inbox/${encodeURIComponent(id)}`);
  }

  function loadOlderMessages() {
    if (!messageListRef.current || !messagesQuery.hasNextPage || messagesQuery.isFetchingNextPage) {
      return;
    }
    previousScrollHeightRef.current = messageListRef.current.scrollHeight;
    pendingScrollConversationIdRef.current = conversationId ?? null;
    void messagesQuery.fetchNextPage();
  }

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
            <div>
              <h2 id="inbox-list-title" ref={listHeadingRef} tabIndex={-1}>
                {user?.role === "AGENT" ? "Assigned conversations" : "Conversations"}
              </h2>
              <p>
                {conversationsQuery.isPending
                  ? "Loading conversations…"
                  : `${conversationTotal} ${conversationTotal === 1 ? "conversation" : "conversations"}`}
              </p>
            </div>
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

          <div className="inbox-filters">
            <label className="form-field" htmlFor="inbox-status-filter">
              <span>Status</span>
              <select
                id="inbox-status-filter"
                onChange={(event) => setStatus(event.target.value as ConversationStatus | "")}
                value={status}
              >
                {Object.entries(STATUS_LABELS)
                  .filter(([value]) => user?.role !== "AGENT" || value !== "UNASSIGNED")
                  .map(([value, label]) => (
                    <option key={value || "all"} value={value}>{label}</option>
                  ))}
              </select>
            </label>
            {user?.role === "AGENT" ? (
              <div className="form-field">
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
                <select
                  disabled={pagesQuery.isPending || pagesQuery.isError}
                  id="inbox-page-filter"
                  onChange={(event) => setPageId(event.target.value)}
                  value={pageId}
                >
                  <option value="">All available Pages</option>
                  {pagesQuery.data?.map((page) => (
                    <option key={page.id} value={page.id}>{page.name}</option>
                  ))}
                </select>
              </label>
            )}
            <div
              aria-label="Conversation quick filters"
              role="group"
              style={{ display: "flex", alignItems: "end", gap: "0.4rem", flexWrap: "wrap" }}
            >
              <Button
                aria-pressed={unreadOnly}
                onClick={() => setUnreadOnly((value) => !value)}
                size="small"
                variant={unreadOnly ? "default" : "outline"}
              >
                Unread
              </Button>
              <Button
                aria-pressed={needsReplyOnly}
                onClick={() => setNeedsReplyOnly((value) => !value)}
                size="small"
                variant={needsReplyOnly ? "default" : "outline"}
              >
                Needs reply
              </Button>
              {canFilterOverdue && (
                <Button
                  aria-pressed={overdueOnly}
                  onClick={() => setOverdueOnly((value) => !value)}
                  size="small"
                  variant={overdueOnly ? "default" : "outline"}
                >
                  Overdue
                </Button>
              )}
            </div>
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

          <div className="inbox-list-scroll">
            {conversationsQuery.isPending ? (
              <div className="inbox-loading" role="status">
                <span className="loading-dot" aria-hidden="true" />
                <span>Loading conversations…</span>
              </div>
            ) : conversationsQuery.isError &&
              ([401, 403].includes(conversationListErrorStatus ?? 0) || conversationItems.length === 0) ? (
              <div className="inbox-state">
                <p className="inbox-state-title">
                  {conversationListErrorStatus === 401
                    ? "Your session has expired."
                    : conversationListErrorStatus === 403
                      ? "You do not have access to this inbox."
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
                  {search || status || pageId || selectedPageIds.length || unreadOnly || needsReplyOnly || (canFilterOverdue && overdueOnly)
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
                    <li key={item.id}>
                      <button
                        aria-current={conversationId === item.id ? "true" : undefined}
                        className={`inbox-conversation${conversationId === item.id ? " is-selected" : ""}`}
                        onClick={() => selectConversation(item.id)}
                        ref={lastSelectedConversationIdRef.current === item.id ? selectedConversationButtonRef : undefined}
                        type="button"
                      >
                        <span className="inbox-contact-avatar" aria-hidden="true">
                          {contactInitials(item.contact.displayName)}
                        </span>
                        <span className="inbox-conversation-body">
                          <span className="inbox-conversation-topline">
                            <strong>{item.contact.displayName || "Facebook contact"}</strong>
                            <time dateTime={item.lastMessageAt ?? item.updatedAt}>
                              {formatTime(item.lastMessageAt ?? item.updatedAt)}
                            </time>
                          </span>
                          <span className="inbox-conversation-preview">{previewFor(item)}</span>
                          <span className="inbox-conversation-meta">
                            <span className="page-chip">{item.page.name}</span>
                            <span className={STATUS_CLASSES[item.status]}>{STATUS_LABELS[item.status]}</span>
                            {item.isUnread && (
                              <span
                                aria-label="Unread conversation"
                                className="status-pill status-pill--unread"
                              >
                                Unread
                              </span>
                            )}
                            {needsReply(item) && (
                              <span className="status-pill status-pill--needs-reply">
                                Needs reply
                              </span>
                            )}
                            {item.isReplyOverdue && (
                              <span className="status-pill status-pill--unread">
                                Reply overdue
                              </span>
                            )}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {conversationsQuery.isError && (
                  <p className="inbox-inline-error" role="status">
                    Refresh failed. Showing the conversations already loaded.
                  </p>
                )}
                {conversationsQuery.hasNextPage && (
                  <Button
                    className="inbox-load-more"
                    disabled={conversationsQuery.isFetchingNextPage}
                    onClick={() => void conversationsQuery.fetchNextPage()}
                    variant="outline"
                  >
                    {conversationsQuery.isFetchingNextPage ? "Loading…" : "Load more conversations"}
                  </Button>
                )}
                {conversationsQuery.isFetchNextPageError && (
                  <p className="inbox-inline-error" role="alert">
                    More conversations could not be loaded. Use the button to retry.
                  </p>
                )}
              </>
            )}
          </div>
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
                onClick={() => navigate("/inbox")}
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
                <Button onClick={() => navigate("/inbox")} variant="outline">Back to inbox</Button>
              ) : (
                <Button onClick={() => void conversationQuery.refetch()} variant="outline">Retry</Button>
              )}
            </div>
          ) : conversation ? (
            <>
              <header className="inbox-thread-header">
                <Button
                  className="inbox-mobile-back"
                  onClick={() => navigate("/inbox")}
                  variant="ghost"
                >
                  <ArrowLeft aria-hidden="true" size={16} /> Back
                </Button>
                <div className="inbox-thread-contact">
                  <span className="inbox-contact-avatar" aria-hidden="true">
                    {contactInitials(conversation.contact.displayName)}
                  </span>
                  <div>
                    <h2>{conversation.contact.displayName || "Facebook contact"}</h2>
                    <p>{conversation.page.name}</p>
                  </div>
                </div>
                <div className="inbox-thread-summary">
                  <span className={STATUS_CLASSES[conversation.status]}>
                    {STATUS_LABELS[conversation.status]}
                  </span>
                  {needsReply(conversation) && (
                    <span className="status-pill status-pill--needs-reply">Needs reply</span>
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
                  <span>
                    {conversation.assignedAgent
                      ? `Assigned to ${conversation.assignedAgent.fullName || "an agent"}`
                      : "Unassigned"}
                  </span>
                </div>
              </header>

              <div className="inbox-thread-actions" aria-label="Conversation actions">
                <div className="inbox-thread-actions__status">
                  {(["ASSIGNED", "IN_PROGRESS", "WAITING_CUSTOMER"] as ConversationStatus[]).includes(conversation.status) && (
                    <Button
                      aria-label="Resolve conversation"
                      disabled={statusMutation.isPending || isThreadAccessRevoked}
                      onClick={() => {
                        setThreadActionFeedback(null);
                        statusMutation.mutate({ conversationId: conversation.id, status: "RESOLVED" });
                      }}
                      variant="outline"
                    >
                      {statusMutation.isPending ? "Updating…" : "Resolve"}
                    </Button>
                  )}
                  {conversation.status === "RESOLVED" && isSupervisor && (
                    <Button
                      aria-label="Close conversation"
                      disabled={statusMutation.isPending}
                      onClick={() => {
                        setThreadActionFeedback(null);
                        statusMutation.mutate({ conversationId: conversation.id, status: "CLOSED" });
                      }}
                      variant="outline"
                    >
                      {statusMutation.isPending ? "Updating…" : "Close"}
                    </Button>
                  )}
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
                          <select
                            aria-label="Assign conversation to agent"
                            disabled={pageAgentMembershipsQuery.isPending || assignmentMutation.isPending}
                            id="inbox-thread-assign-agent"
                            onChange={(event) => setAssignmentSelection({
                              key: conversation.id,
                              value: event.target.value,
                            })}
                            value={
                              assignmentSelection.key === conversation.id
                                ? assignmentSelection.value
                                : conversation.assignedAgentId ?? ""
                            }
                          >
                            <option value="">Choose an agent</option>
                            {conversation.assignedAgentId &&
                              !pageAgentMembershipsQuery.data?.some(
                                (membership) => membership.agentId === conversation.assignedAgentId,
                              ) && (
                                <option value={conversation.assignedAgentId}>
                                  Current assignee · {conversation.assignedAgent?.fullName || "Agent"}
                                </option>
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
                                  <option key={membership.agentId} value={membership.agentId}>
                                    {name}
                                  </option>
                                );
                              })}
                          </select>
                        </label>
                        <Button
                          aria-label="Assign conversation"
                          disabled={
                            pageAgentMembershipsQuery.isPending ||
                            assignmentMutation.isPending ||
                            !(
                              assignmentSelection.key === conversation.id
                                ? assignmentSelection.value
                                : conversation.assignedAgentId
                            ) ||
                            (assignmentSelection.key === conversation.id
                              ? assignmentSelection.value
                              : conversation.assignedAgentId) === conversation.assignedAgentId
                          }
                          onClick={() => {
                            const agentId = assignmentSelection.key === conversation.id
                              ? assignmentSelection.value
                              : conversation.assignedAgentId;
                            if (!agentId) return;
                            setThreadActionFeedback(null);
                            assignmentMutation.mutate({ conversationId: conversation.id, agentId });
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
              {threadActionFeedback?.conversationId === conversation.id && (
                <p
                  className={threadActionFeedback.kind === "error" ? "inbox-inline-error" : "inbox-thread-action-notice"}
                  role={threadActionFeedback.kind === "error" ? "alert" : "status"}
                >
                  {threadActionFeedback.message}
                </p>
              )}

              <div className="inbox-history-toolbar">
                <span>Message history</span>
                {messagesQuery.hasNextPage && (
                  <Button
                    disabled={messagesQuery.isFetchingNextPage}
                    onClick={() => loadOlderMessages()}
                    size="small"
                    variant="outline"
                  >
                    {messagesQuery.isFetchingNextPage ? "Loading older…" : "Load older messages"}
                  </Button>
                )}
              </div>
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

              <div
                aria-label="Conversation message history"
                className="inbox-message-list"
                ref={messageListRef}
                role="region"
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
                      <Button onClick={() => navigate("/inbox")} variant="outline">Back to inbox</Button>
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
                    {timelineMessages.map((message) => (
                      <li
                        className={`inbox-message${message.direction === "OUTBOUND" ? " is-outbound" : " is-inbound"}`}
                        key={message.id}
                      >
                        <div className="inbox-message-bubble">
                          <span className="inbox-message-sender">{messageSender(message)}</span>
                          <p>{messageFallback(message)}</p>
                          <time dateTime={message.sentAt}>{formatTime(message.sentAt)}</time>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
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
                  pageName={conversation.page.name}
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
    </div>
  );
}
