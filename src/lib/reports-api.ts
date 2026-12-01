import { apiRequest } from "./api";
import type {
  AgentHandoffsResponse,
  AnalyticsOverviewResponse,
  PageTelemetryResponse,
  ReportFilters,
} from "../types/reports";

function buildReportQuery(filters: ReportFilters, includeBusinessDay = false) {
  const params = new URLSearchParams({
    from: filters.from,
    to: filters.to,
    timeZone: filters.timeZone,
  });
  filters.pageIds.forEach((pageId) => params.append("pageIds", pageId));
  if (includeBusinessDay && filters.businessDayStartHour !== undefined) {
    params.set("businessDayStartHour", String(filters.businessDayStartHour));
  }
  if (filters.agentId) params.set("agentId", filters.agentId);
  return params.toString();
}

export function getAnalyticsOverview(filters: ReportFilters) {
  return apiRequest<AnalyticsOverviewResponse>(
    `/analytics/overview?${buildReportQuery(filters)}`,
  );
}

export function getPageTelemetry(filters: ReportFilters) {
  return apiRequest<PageTelemetryResponse>(
    `/analytics/pages?${buildReportQuery(filters, true)}`,
  );
}

export function getAgentHandoffs(filters: ReportFilters) {
  return apiRequest<AgentHandoffsResponse>(
    `/analytics/handoffs?${buildReportQuery(filters)}`,
  );
}
