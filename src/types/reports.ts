import type { PageConnectionStatus, UUID } from "./api";

export type ReportFilters = {
  from: string;
  to: string;
  timeZone: string;
  pageIds: string[];
  businessDayStartHour?: 0 | 21;
  agentId?: UUID;
};

export type AnalyticsPeriod = {
  from: string;
  to: string;
  timeZone: string;
  businessDayStartHour: 0 | 21;
  historyFrom: string | null;
  historyTo: string | null;
  historyComplete: boolean;
  completeConversations: number;
  totalConversations: number;
  pageIds: UUID[];
};

export type ReportResponseRanges = {
  under5Minutes: number;
  minutes5To15: number;
  minutes15To60: number;
  hours1To4: number;
  hours4To24: number;
  over24Hours: number;
};

export type ReportDailyActivity = {
  date: string;
  inboundMessages: number;
  humanReplies: number;
};

export type ResponseMeasures = {
  avgSeconds: number | null;
  medianSeconds: number | null;
  p90Seconds: number | null;
  maxSeconds: number | null;
  count: number;
};

export type ReportByPage = {
  pageId: UUID;
  pageName: string;
  activeConversations: number;
  inboundMessages: number;
  humanReplies: number;
  unknownPageReplies: number;
  externalReplies: number;
  avgFirstResponseSeconds: number | null;
  medianFirstResponseSeconds: number | null;
  firstResponseCount: number;
  avgResponseSeconds: number | null;
  medianResponseSeconds: number | null;
  maxResponseSeconds: number | null;
  responseCount: number;
  unassignedConversations: number;
  queueCount: number;
  queueOldestSeconds: number | null;
  connectionStatus: PageConnectionStatus;
  lastSyncAt: string | null;
  backfillPending: boolean;
};

export type ReportWorkload = {
  agentId: UUID;
  agentName: string;
  currentAssigned: number;
  periodReplies: number;
  avgResponseSeconds: number | null;
  medianResponseSeconds: number | null;
  responseCount: number;
};

export type AnalyticsOverviewResponse = {
  period: AnalyticsPeriod;
  totals: {
    activeConversations: number;
    inboundMessages: number;
    humanReplies: number;
    convoxReplies: number;
    externalReplies: number;
    automatedReplies: number;
    avgFirstResponseSeconds: number | null;
    medianFirstResponseSeconds: number | null;
    firstResponseCount: number;
    avgResponseSeconds: number | null;
    medianResponseSeconds: number | null;
    p90ResponseSeconds: number | null;
    maxResponseSeconds: number | null;
    responseCount: number;
    sla: {
      total: number;
      within5Minutes: number;
      within15Minutes: number;
      within1Hour: number;
    };
    needsHumanReply: number;
    waiting24h: number;
    oldestWaitingSeconds: number | null;
    outsideReplyWindow: number;
    unassignedConversations: number;
    timeoutHandoffs: number;
  };
  responseRanges: ReportResponseRanges;
  daily: ReportDailyActivity[];
  byPage: ReportByPage[];
  workload: ReportWorkload[];
};

export type PageTelemetryResponse = {
  period: AnalyticsPeriod;
  overall: {
    customers: number;
    inboundMessages: number;
    humanReplies: number;
    convoxReplies: number;
    externalReplies: number;
    unknownPageReplies: number;
    automatedReplies: number;
    conversationsReplied: number;
    responseRate: number | null;
    waitingFromPeriod: number;
    waiting: { count: number; over24h: number; oldestSeconds: number | null };
    unassignedConversations: number;
    response: ResponseMeasures;
    firstResponse: ResponseMeasures;
    sla: {
      total: number;
      within5Minutes: number;
      within15Minutes: number;
      within1Hour: number;
    };
    hourly: Array<{
      hour: number;
      inboundMessages: number;
      humanReplies: number;
    }>;
  };
  items: Array<{
    pageId: UUID;
    pageName: string;
    category: string | null;
    activeConversations: number;
    customers: number;
    inboundMessages: number;
    humanReplies: number;
    convoxReplies: number;
    externalReplies: number;
    unknownPageReplies: number;
    automatedReplies: number;
    conversationsReplied: number;
    responseRate: number | null;
    waitingFromPeriod: number;
    waiting: { count: number; over24h: number; oldestSeconds: number | null };
    unassignedConversations: number;
    response: ResponseMeasures;
    firstResponse: ResponseMeasures;
    sla: {
      total: number;
      within5Minutes: number;
      within15Minutes: number;
      within1Hour: number;
    };
    connectionStatus: PageConnectionStatus;
    lastSyncAt: string | null;
    backfillPending: boolean;
    historyComplete: boolean;
  }>;
  categoryTotals: Array<{
    category: string;
    customers: number;
    inboundMessages: number;
    humanReplies: number;
    responseRate: number | null;
  }>;
};

export type HandoffAgentSummary = {
  agentId: UUID;
  agentName: string;
  count: number;
};

export type TimeoutHandoff = {
  assignmentId: UUID;
  conversationId: UUID;
  contactName: string | null;
  pageId: UUID;
  pageName: string;
  originalAgentId: UUID;
  originalAgentName: string;
  replacementAgentId: UUID;
  replacementAgentName: string;
  replyWaitStartedAt: string;
  replyDeadlineAt: string;
  actualHandoffAt: string;
  thresholdHours: number;
};

export type OverdueConversation = {
  conversationId: UUID;
  contactName: string | null;
  pageId: UUID;
  pageName: string;
  originalAgentId: UUID;
  originalAgentName: string;
  replyWaitStartedAt: string;
  replyDeadlineAt: string;
  thresholdHours: number;
};

export type AgentHandoffsResponse = {
  period: AnalyticsPeriod;
  byAgent: HandoffAgentSummary[];
  items: TimeoutHandoff[];
  overdueItems: OverdueConversation[];
  total: number;
};
