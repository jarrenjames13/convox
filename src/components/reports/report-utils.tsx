import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Clock3, Database } from "lucide-react";
import type { AnalyticsPeriod } from "../../types/reports";
import { formatCount, formatPeriod } from "./report-formatters";

export function MetricCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <article className="card report-metric-card">
      <div className="report-metric-heading">
        <span>{label}</span>
        {icon && <span className="report-metric-icon" aria-hidden="true">{icon}</span>}
      </div>
      <strong className="report-metric-value">{value}</strong>
      {detail && <p className="report-metric-detail">{detail}</p>}
    </article>
  );
}

export function ReportPeriodNote({ period }: { period: AnalyticsPeriod }) {
  return (
    <div className="report-period-note">
      <div>
        <Clock3 aria-hidden="true" size={16} />
        <span>
          {formatPeriod(period)} · {period.timeZone}
        </span>
      </div>
      <div className={period.historyComplete ? "is-complete" : "is-incomplete"}>
        {period.historyComplete ? (
          <CheckCircle2 aria-hidden="true" size={16} />
        ) : (
          <AlertCircle aria-hidden="true" size={16} />
        )}
        <span>
          {period.historyComplete
            ? "History complete for this period"
            : `History available ${period.historyFrom ?? "from an unknown date"} to ${period.historyTo ?? "present"}`}
        </span>
      </div>
      <div className="report-period-coverage">
        <Database aria-hidden="true" size={15} />
        <span>
          {formatCount(period.completeConversations)} of {formatCount(period.totalConversations)} conversations have complete history · {formatCount(period.pageIds.length)} Pages · {period.businessDayStartHour === 21 ? "9 PM" : "midnight"} business-day start
        </span>
      </div>
    </div>
  );
}

export function ReportLoading({ label = "Loading report…" }: { label?: string }) {
  return (
    <div className="card report-state" role="status">
      <span className="report-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ReportError({
  title = "This report could not be loaded",
  message = "Check your connection and try again.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="card report-state report-state--error" role="alert">
      <AlertCircle aria-hidden="true" size={19} />
      <div>
        <strong>{title}</strong>
        <p>{message}</p>
      </div>
    </div>
  );
}

export function ReportEmpty({
  title = "No activity in this period",
  message = "Try a different date range or Page selection.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="card report-empty-state">
      <Database aria-hidden="true" size={22} />
      <h2>{title}</h2>
      <p>{message}</p>
    </div>
  );
}

export function ReportSectionHeading({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="report-section-heading">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {actions}
    </div>
  );
}

export function PageHealthLabel({ status, backfillPending }: { status: string; backfillPending: boolean }) {
  const normalized = status.toLocaleLowerCase();
  const label =
    normalized === "healthy"
      ? "Healthy"
      : normalized === "unhealthy"
        ? "Needs attention"
        : normalized === "unconfigured"
          ? "Not connected"
          : "Not checked";
  return (
    <span className={`report-health report-health--${normalized}`}>
      <span aria-hidden="true" />
      {label}{backfillPending ? " · Importing" : ""}
    </span>
  );
}
