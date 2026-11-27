import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Inbox, Search } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ApiError,
  getConversation,
  getFacebookPages,
  listConversationMessages,
  listConversations,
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
  ConversationStatus,
  ConversationSummaryResponseDto,
  FacebookPageListResponseDto,
} from "../types/api";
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

function formatTime(value: string | null) {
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
  switch (message.messageType) {
    case "IMAGE":
      return "Photo attachment · preview unavailable";
    case "VIDEO":
      return "Video attachment · preview unavailable";
    case "AUDIO":
      return "Audio attachment · preview unavailable";
    case "FILE":
      return "File attachment · preview unavailable";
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

function demoConversationPage(
  search: string,
  status: ConversationStatus | "",
  pageId: string,
  page: number,
) {
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const items = conversationListFixture.items.filter((conversation) => {
    if (status && conversation.status !== status) return false;
    if (pageId && conversation.pageId !== pageId) return false;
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
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ConversationStatus | "">("");
  const [pageId, setPageId] = useState("");
  const messageListRef = useRef<HTMLDivElement>(null);
  const threadPaneRef = useRef<HTMLDivElement>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const selectedConversationButtonRef = useRef<HTMLButtonElement>(null);
  const lastSelectedConversationIdRef = useRef<string | null>(null);
  const previousConversationIdRef = useRef<string | null>(null);
  const previousScrollHeightRef = useRef<number | null>(null);
  const pendingScrollConversationIdRef = useRef<string | null>(null);
  const lastThreadIdRef = useRef<string | null>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  useEffect(() => {
    if (user?.role === "AGENT" && status === "UNASSIGNED") setStatus("");
  }, [status, user?.role]);

  const pagesQuery = useQuery({
    queryKey: ["facebook-pages", user?.id, isDemo],
    queryFn: (): Promise<FacebookPageListResponseDto> =>
      isDemo ? Promise.resolve(pageListFixture) : getFacebookPages(),
    enabled: Boolean(user),
  });

  const conversationsQuery = useInfiniteQuery({
    queryKey: ["conversations", user?.id, isDemo, search, status, pageId],
    queryFn: ({ pageParam }) =>
      isDemo
        ? Promise.resolve(demoConversationPage(search, status, pageId, pageParam))
        : listConversations({
            ...(search ? { search } : {}),
            ...(status ? { status } : {}),
            ...(pageId ? { pageId } : {}),
            page: pageParam,
            limit: PAGE_SIZE,
          }),
    enabled: Boolean(user),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page * lastPage.limit < lastPage.total
        ? lastPage.page + 1
        : undefined,
  });

  const conversationQuery = useQuery({
    queryKey: ["conversation", user?.id, isDemo, conversationId],
    queryFn: () =>
      isDemo
        ? Promise.resolve(demoConversationDetail(conversationId!))
        : getConversation(conversationId!),
    enabled: Boolean(user && conversationId),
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
  });

  const conversationItems =
    conversationsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const conversationTotal = conversationsQuery.data?.pages[0]?.total ?? 0;
  const conversation = conversationQuery.data;
  const timelineMessages = useMemo(
    () =>
      (messagesQuery.data?.pages.flatMap((page) => page.items) ?? []).sort(
        (first, second) =>
          Date.parse(first.sentAt) - Date.parse(second.sentAt) ||
          first.id.localeCompare(second.id),
      ),
    [messagesQuery.data],
  );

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
          </div>

          {pagesQuery.isError && (
            <p className="inbox-inline-error" role="status">
              Page filters are unavailable. The conversation list can still be used.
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
                  {search || status || pageId
                    ? "No conversations match these filters."
                    : user?.role === "AGENT" && pagesQuery.data?.length === 0
                      ? "No Pages are assigned to this account."
                      : user?.role === "AGENT"
                        ? "No assigned conversations yet."
                        : "No conversations are available yet."}
                </p>
                {user?.role === "AGENT" && pagesQuery.data?.length === 0 && !search && !status && !pageId && (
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
                  <span>
                    {conversation.assignedAgent
                      ? `Assigned to ${conversation.assignedAgent.fullName || "an agent"}`
                      : "Unassigned"}
                  </span>
                </div>
              </header>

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
            </>
          ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
