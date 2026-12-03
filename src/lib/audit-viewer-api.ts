import { apiRequest } from "./api";
import type { AuditLogFilters, AuditLogListResponse } from "../types/audit-viewer";

export function getAuditLogs(filters: AuditLogFilters = {}) {
  const query = new URLSearchParams();
  if (filters.limit !== undefined) query.set("limit", String(filters.limit));
  if (filters.cursor) query.set("cursor", filters.cursor);
  if (filters.action) query.set("action", filters.action);
  if (filters.resourceType) query.set("resourceType", filters.resourceType);
  const suffix = query.size ? `?${query.toString()}` : "";
  return apiRequest<AuditLogListResponse>(`/audit-logs${suffix}`);
}

export function getReplyClassificationReport() {
  return apiRequest<{ items: Array<{
    code: string; reviewed: number; overrides: number;
    precision: number | null; recall: number | null; flagged: boolean;
  }> }>("/audit-logs/reply-classification");
}
