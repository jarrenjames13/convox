export interface AuditLogItem {
  id: string;
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadata: Record<string, string | number | boolean | string[]> | null;
  createdAt: string;
}

export interface AuditLogListResponse {
  items: AuditLogItem[];
  nextCursor: string | null;
}

export interface AuditLogFilters {
  limit?: number;
  cursor?: string;
  action?: string;
  resourceType?: string;
}
