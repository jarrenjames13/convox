import {
  agentListFixture,
  conversationListFixture,
  conversationMessagesFixture,
  pageAgentMembershipFixture,
  pageListFixture,
} from "./fixtures";
import type { MobileRelease } from "../types/mobile-releases";
import type { AnalyticsOverviewResponse, PageTelemetryResponse } from "../types/reports";
import type { PageConfigurationResponseDto } from "../types/api";

const date = "2026-11-27T01:42:00.000Z";
const agent = agentListFixture[0];
const pages: PageConfigurationResponseDto[] = pageListFixture.map((page) => ({
  ...page, conversationStartDate: "2026-11-01", timeZone: "Asia/Manila",
  cutoffAt: "2026-10-31T16:00:00.000Z", hasCredentials: true, connectionStatus: "HEALTHY",
  lastConnectionCheckAt: date, lastSyncAt: date, backfillPending: false, humanAgentEnabled: true,
}));

const release: MobileRelease = {
  id: "sample-release", platform: "android", channel: "production", version: "1.2.0",
  buildNumber: 12, releaseNotes: "Improved Inbox navigation.", publishedAt: date,
  minimumOsVersion: "10", packageName: "com.convox.mobile", sha256: "a".repeat(64),
  signingCertificateSha256: "b".repeat(64), sizeBytes: 22_000_000, downloadPath: null,
  status: "PUBLISHED", verificationState: "VERIFIED_MANUAL",
};

const sla = { total: 36, within5Minutes: 12, within15Minutes: 24, within1Hour: 32 };
const response = { avgSeconds: 1040, medianSeconds: 620, p90Seconds: 1900, maxSeconds: 4800, count: 36 };
const waiting = { count: 7, over24h: 2, oldestSeconds: 90000 };

function reportData(query: URLSearchParams) {
  const selection = query.getAll("pageIds");
  const selected = pages.filter(({ id }) => !selection.length || selection.includes(id));
  const from = query.get("from") ?? "2026-11-21";
  const to = query.get("to") ?? "2026-11-27";
  const period = {
    from, to, timeZone: query.get("timeZone") ?? "Asia/Manila", businessDayStartHour: 0 as const,
    historyFrom: from, historyTo: to, historyComplete: true,
    completeConversations: 48, totalConversations: 48, pageIds: selected.map(({ id }) => id),
  };
  const activity = { inboundMessages: 126, humanReplies: 94, convoxReplies: 82, externalReplies: 12, automatedReplies: 10 };
  const byPage = selected.map((page) => ({
    pageId: page.id, pageName: page.name, activeConversations: 24, inboundMessages: 63, humanReplies: 47,
    unknownPageReplies: 0, externalReplies: 6, avgFirstResponseSeconds: 1040,
    medianFirstResponseSeconds: 620, firstResponseCount: 18, avgResponseSeconds: 1040,
    medianResponseSeconds: 620, maxResponseSeconds: 4800, responseCount: 18, unassignedConversations: 2,
    queueCount: 4, queueOldestSeconds: 3600, connectionStatus: page.connectionStatus,
    lastSyncAt: date, backfillPending: false,
  }));
  const overview: AnalyticsOverviewResponse = {
    period,
    totals: {
      ...activity, activeConversations: 48, avgFirstResponseSeconds: 1040, medianFirstResponseSeconds: 620,
      firstResponseCount: 36, avgResponseSeconds: 1040, medianResponseSeconds: 620, p90ResponseSeconds: 1900,
      maxResponseSeconds: 4800, responseCount: 36, sla, needsHumanReply: 7, waiting24h: 2,
      oldestWaitingSeconds: 90000, outsideReplyWindow: 2, unassignedConversations: 4, timeoutHandoffs: 1,
    },
    responseRanges: { under5Minutes: 12, minutes5To15: 12, minutes15To60: 8, hours1To4: 4, hours4To24: 0, over24Hours: 0 },
    daily: [{ date: from, inboundMessages: 53, humanReplies: 41 }, { date: to, inboundMessages: 73, humanReplies: 53 }],
    byPage,
    workload: [{ agentId: agent.userId, agentName: "Taylor Kim", currentAssigned: 3, periodReplies: 19,
      avgResponseSeconds: 1040, medianResponseSeconds: 620, responseCount: 19 }],
  };
  const telemetryStats = {
    ...activity, customers: 48, unknownPageReplies: 0, conversationsReplied: 42, responseRate: 87.5,
    waitingFromPeriod: 7, waiting, unassignedConversations: 4, response, firstResponse: response, sla,
  };
  const telemetry: PageTelemetryResponse = {
    period,
    overall: { ...telemetryStats, hourly: Array.from({ length: 24 }, (_, hour) => ({
      hour, inboundMessages: hour >= 8 && hour <= 17 ? 12 : 0, humanReplies: hour >= 8 && hour <= 17 ? 9 : 0,
    })) },
    items: selected.map((page) => ({ ...telemetryStats, pageId: page.id, pageName: page.name,
      category: page.category, activeConversations: 24, connectionStatus: page.connectionStatus,
      lastSyncAt: date, backfillPending: false, historyComplete: true })),
    categoryTotals: selected.map((page) => ({ category: page.category ?? "Other", customers: 24,
      inboundMessages: 63, humanReplies: 47, responseRate: 87.5 })),
  };
  const handoff = {
    assignmentId: "sample-assignment", conversationId: conversationListFixture.items[0].id,
    contactName: "Sample contact 01", pageId: pages[0].id, pageName: pages[0].name,
    originalAgentId: agent.userId, originalAgentName: "Taylor Kim", replacementAgentId: "sample-agent-2",
    replacementAgentName: "Sam Lee", replyWaitStartedAt: date, replyDeadlineAt: "2026-11-28T01:42:00.000Z",
    actualHandoffAt: "2026-11-28T01:45:00.000Z", thresholdHours: 24,
  };
  return { overview, telemetry, handoffs: { period, byAgent: [{ agentId: agent.userId, agentName: "Taylor Kim",
    count: 1 }], items: [handoff], overdueItems: [], total: 1 } };
}

export function previewResponse(path: string, init: RequestInit): Response {
  const { pathname, searchParams } = new URL(path, "https://preview.invalid");
  const method = init.method?.toUpperCase() ?? "GET";
  const [, section, id, action] = pathname.split("/");
  if (section === "conversations" && action === "read" && method === "POST") {
    return Response.json({ conversationId: id, lastReadMessageId: null, lastReadMessageAt: date });
  }
  if (method !== "GET") {
    return Response.json({ error: { message: "This action is unavailable in the sample workspace." } }, { status: 403 });
  }
  if (section === "analytics") {
    const reports = reportData(searchParams);
    if (id === "overview") return Response.json(reports.overview);
    if (id === "pages") return Response.json(reports.telemetry);
    if (id === "handoffs") return Response.json(reports.handoffs);
  }
  if (pathname === "/pages") return Response.json(pageListFixture);
  if (pathname === "/pages/config") return Response.json(pages);
  if (section === "pages" && action === "agents") {
    return Response.json(id === pages[0].id ? [pageAgentMembershipFixture] : []);
  }
  if (section === "pages" && (action === "sync-runs" || action === "webhook-failures")) return Response.json([]);
  if (pathname === "/agents") return Response.json(agentListFixture);
  if (pathname === "/agents/me/presence") return Response.json(agent);
  if (pathname === "/agents/me/inbox-pages") {
    return Response.json({ items: pages.map(({ id: pageId, name }) => ({ id: pageId, name, unreadCount: 1 })), selectedPageIds: [] });
  }
  if (pathname === "/users/admins") {
    return Response.json([{ ...agent.user, id: "sample-admin", username: "jamie.rivera",
      email: "jamie@example.invalid", firstName: "Jamie", lastName: "Rivera", fullName: "Jamie Rivera", role: "ADMIN" }]);
  }
  if (pathname === "/auth/facebook/status") return Response.json({ linked: false });
  if (pathname === "/audit-logs") return Response.json({ items: [{ id: "sample-audit", actorUserId: "sample-admin",
    action: "PAGE_UPDATED", resourceType: "FacebookPage", resourceId: pages[0].id, metadata: null, createdAt: date }], nextCursor: null });
  if (section === "quick-replies" || action === "quick-replies") return Response.json({ items: [{
    id: "sample-reply", pageId: null, title: "Campus tours", content: "Tours are available on Fridays.",
    isEnabled: true, createdAt: date, updatedAt: date,
  }] });
  if (pathname === "/mobile/releases" || pathname === "/mobile/releases/manage") {
    return Response.json(searchParams.get("channel") === "production" ? [release] : []);
  }
  if (pathname === "/mobile/update-policy") return Response.json({ platform: "android", channel: searchParams.get("channel"),
    latestRelease: searchParams.get("channel") === "production" ? release : null,
    requiredUpdate: false, minimumSupportedBuild: null, minimumRelease: null });
  if (section === "conversations" && !id) {
    const items = conversationListFixture.items.filter((item) =>
      (!searchParams.get("pageId") || item.pageId === searchParams.get("pageId")) &&
      (!searchParams.get("status") || item.status === searchParams.get("status")) &&
      (!searchParams.get("search") || item.contact.displayName?.toLowerCase().includes(searchParams.get("search")!.toLowerCase())));
    return Response.json({ ...conversationListFixture, items, total: items.length });
  }
  if (section === "conversations" && id) {
    const conversation = conversationListFixture.items.find((item) => item.id === id);
    if (conversation && action === "messages") return Response.json({
      items: conversation.messages.map((message) => ({ ...conversationMessagesFixture.items[0], ...message,
        conversationId: id, createdAt: message.sentAt, senderType: message.direction === "INBOUND" ? "CUSTOMER" : "AGENT" })),
      nextCursor: null,
    });
    if (conversation && action === "reply-eligibility") return Response.json({
      allowed: true, reason: null, expiresAt: null, humanAgentConfirmationRequired: false,
    });
    if (conversation && !action) return Response.json({ ...conversation, assignments: [] });
  }
  return Response.json({ error: { message: "No sample data is available for this request." } }, { status: 404 });
}
