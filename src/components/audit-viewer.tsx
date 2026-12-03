import { ScrollArea } from "./ui/scroll-area";
import { Select, SelectItem } from "./ui/select";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { AlertCircle, ClipboardList, RotateCw } from "lucide-react";
import { useState } from "react";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { getAuditLogs, getReplyClassificationReport } from "../lib/audit-viewer-api";
import type { AuditLogItem } from "../types/audit-viewer";
import { formatDateTime } from "./reports/report-formatters";
import "./reports/reports.css";

const ACTIONS = [
  "admin.created",
  "agent.created",
  "agent.updated",
  "agent.enabled",
  "agent.disabled",
  "super_admin.bootstrapped",
  "user.session_started",
  "user.session_ended",
  "password_recovery.requested",
  "password_recovery.completed",
  "facebook.identity.linked",
  "facebook.identity.unlinked",
  "page.created",
  "page.updated",
  "page.connection_checked",
  "page.activated",
  "page.deactivated",
  "page.agent_assigned",
  "page.agent_removed",
  "page.history_sync_requested",
  "page.history_sync_replayed",
  "page.quick_reply.created",
  "page.quick_reply.updated",
  "page.quick_reply.disabled",
  "conversation.assignment_revoked",
  "conversation.manually_assigned",
  "conversation.resolved",
  "conversation.closed",
  "conversation.reopened",
  "message.send_attempt_succeeded",
  "message.send_attempt_failed",
  "message.send_attempt_unknown",
  "message.sent",
  "message.send_failed",
  "message.send_unknown",
  "message.external_human_reply_confirmed",
  "message.external_reply_classified",
  "mobile_release.draft_created",
  "mobile_release.verification_rejected",
  "mobile_release.verified_manually",
  "mobile_release.published",
  "mobile_release.download_opened",
  "mobile_update_policy.changed",
  "webhook.receipt_replayed",
] as const;

const RESOURCE_TYPES = [
  "admin",
  "agent",
  "user",
  "facebook_identity",
  "facebook_page",
  "page_quick_reply",
  "conversation",
  "message",
  "message_send_attempt",
  "password_recovery",
  "webhook_event_receipt",
  "mobile_release",
  "mobile_update_policy",
] as const;

const LOCAL_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

function label(value: string) {
  return value
    .split(/[._]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toLocaleUpperCase() + part.slice(1))
    .join(" ");
}

function metadataText(value: string | number | boolean | string[]) {
  return Array.isArray(value) ? value.join(", ") : String(value);
}

function AuditEventDetails({ event }: { event: AuditLogItem }) {
  const details = Object.entries(event.metadata ?? {});
  if (!details.length) return <span>—</span>;
  return (
    <dl className="report-event-details">
      {details.map(([key, value]) => (
        <div key={key}>
          <dt>{label(key)}</dt>
          <dd>{metadataText(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AuditViewer() {
  const [showReplyReport, setShowReplyReport] = useState(false);
  const replyReport = useQuery({
    queryKey: ["audit-reply-classification"],
    queryFn: getReplyClassificationReport,
    enabled: showReplyReport,
  });
  const [action, setAction] = useState("");
  const [resourceType, setResourceType] = useState("");
  const query = useInfiniteQuery({
    queryKey: ["audit-logs", action, resourceType],
    queryFn: ({ pageParam }) =>
      getAuditLogs({
        limit: 50,
        ...(pageParam ? { cursor: pageParam } : {}),
        ...(action ? { action } : {}),
        ...(resourceType ? { resourceType } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    retry: false,
  });
  const retryLoadMore = () => {
    void query.fetchNextPage();
  };
  const events = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="route-screen report-screen">
      <header className="page-heading">
        <p className="eyebrow">Administration</p>
        <h1>Audit log</h1>
        <p className="page-description">
          Review account, Page, conversation, and messaging changes. Sensitive metadata is redacted.
        </p>
      </header>

      <section aria-label="Reply classification report">
        <Button size="small" variant="outline" aria-expanded={showReplyReport}
          onClick={() => setShowReplyReport(!showReplyReport)}>Reply classification report</Button>
        {showReplyReport && (
          <div className="report-card">
            <p>Accuracy estimates use manually reviewed replies only.</p>
            {replyReport.isPending && <p role="status">Loading reply classification report…</p>}
            {replyReport.isError && <p role="alert">Could not load the reply classification report.</p>}
            {replyReport.data?.items.length === 0 && <p>No reviewed replies yet.</p>}
            {Boolean(replyReport.data?.items.length) && (
              <table>
                <thead><tr><th>Rule</th><th>Reviewed</th><th>Precision</th><th>Recall</th><th>Overrides</th></tr></thead>
                <tbody>{replyReport.data?.items.map((rule) => (
                  <tr key={rule.code}>
                    <th scope="row">{label(rule.code)}</th>
                    <td>{rule.reviewed}</td>
                    <td>{rule.precision === null ? "—" : `${Math.round(rule.precision * 100)}%`}</td>
                    <td>{rule.recall === null ? "—" : `${Math.round(rule.recall * 100)}%`}</td>
                    <td>{rule.overrides}{rule.flagged && " · above 5%"}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </div>
        )}
      </section>

      <section aria-label="Audit log filters" className="report-filter-bar">
        <div className="report-filter-field">
          <label htmlFor="audit-action-filter">Event</label>
          <Select
            id="audit-action-filter"
            onValueChange={(value) => setAction(value)}
            value={action}
          >
            <SelectItem value="">All events</SelectItem>
            {ACTIONS.map((item) => <SelectItem key={item} value={item}>{label(item)}</SelectItem>)}
          </Select>
        </div>
        <div className="report-filter-field">
          <label htmlFor="audit-resource-filter">Resource</label>
          <Select
            id="audit-resource-filter"
            onValueChange={(value) => setResourceType(value)}
            value={resourceType}
          >
            <SelectItem value="">All resources</SelectItem>
            {RESOURCE_TYPES.map((item) => <SelectItem key={item} value={item}>{label(item)}</SelectItem>)}
          </Select>
        </div>
      </section>

      <Card className="report-panel">
        <div className="report-section-heading">
          <div>
            <h2>Recent events</h2>
            <p>Newest events appear first. Event details include only approved, non-sensitive fields.</p>
          </div>
        </div>

        {query.isPending ? (
          <div className="card report-state" role="status">
            <span className="report-spinner" aria-hidden="true" />
            <span>Loading audit events…</span>
          </div>
        ) : query.isError ? (
          <div className="card report-state report-state--error" role="alert">
            <AlertCircle aria-hidden="true" size={19} />
            <div>
              <strong>Audit events could not be loaded</strong>
              <p>{query.error instanceof Error ? query.error.message : "Check your connection and try again."}</p>
            </div>
            <Button onClick={() => void query.refetch()} variant="outline">
              <RotateCw aria-hidden="true" size={14} /> Retry
            </Button>
          </div>
        ) : events.length === 0 ? (
          <div className="card report-empty-state">
            <ClipboardList aria-hidden="true" size={22} />
            <h2>No audit events found</h2>
            <p>Try another event or resource filter.</p>
          </div>
        ) : (
          <>
            <ScrollArea className="report-table-scroll" orientation="horizontal" viewportProps={{ tabIndex: 0 }}>
              <table className="report-table report-table--compact">
                <thead>
                  <tr>
                    <th scope="col">When ({LOCAL_TIME_ZONE})</th>
                    <th scope="col">Actor ID</th>
                    <th scope="col">Event</th>
                    <th scope="col">Resource</th>
                    <th scope="col">Approved details</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event) => (
                    <tr key={event.id}>
                      <td><time dateTime={event.createdAt}>{formatDateTime(event.createdAt, LOCAL_TIME_ZONE)}</time></td>
                      <td>{event.actorUserId ?? "System"}</td>
                      <th scope="row">{label(event.action)}</th>
                      <td>{label(event.resourceType)}{event.resourceId ? ` · ${event.resourceId}` : ""}</td>
                      <td><AuditEventDetails event={event} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollArea>
            {query.isFetchNextPageError && (
              <p className="report-inline-error" role="alert">
                More audit events could not be loaded.
                <Button onClick={retryLoadMore} size="small" variant="outline">Retry</Button>
              </p>
            )}
            {query.hasNextPage && (
              <Button
                className="audit-viewer-load-more"
                disabled={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
                variant="outline"
              >
                {query.isFetchingNextPage ? "Loading…" : "Load more events"}
              </Button>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
