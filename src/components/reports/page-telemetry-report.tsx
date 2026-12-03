import { ScrollArea } from "../ui/scroll-area";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "../ui/card";
import { getPageTelemetry } from "../../lib/reports-api";
import { ReportFilterBar } from "./report-filters";
import { useReportFilters } from "./report-query-state";
import { formatCount, formatDuration, formatPercent } from "./report-formatters";
import {
  MetricCard,
  PageHealthLabel,
  ReportEmpty,
  ReportError,
  ReportLoading,
  ReportPeriodNote,
  ReportSectionHeading,
} from "./report-utils";
import "./reports.css";

export function PageTelemetryReport() {
  const { filters, update } = useReportFilters(1);
  const query = useQuery({
    queryKey: ["analytics-page-telemetry", filters],
    queryFn: () => getPageTelemetry(filters),
  });
  const data = query.data;

  return (
    <div className="route-screen report-screen">
      <header className="page-heading">
        <p className="eyebrow">Reports</p>
        <h1>Page Telemetry</h1>
        <p className="page-description">
          Compare Page activity, reply timing, unanswered work, and connection health.
        </p>
      </header>
      <ReportFilterBar filters={filters} onChange={update} showBusinessDay />

      {query.isPending ? (
        <ReportLoading label="Loading Page Telemetry…" />
      ) : query.isError || !data ? (
        <ReportError message={query.error instanceof Error ? query.error.message : undefined} />
      ) : (
        <>
          <ReportPeriodNote period={data.period} />
          {!data.period.historyComplete && (
            <p className="report-caveat">
              Imported history is incomplete for part of this period. First-ever reply timing is omitted until Page history is complete.
            </p>
          )}
          <div className="report-source-note">
            <span className="report-day-boundary-badge">
              Day starts {filters.businessDayStartHour === 21 ? "at 9:00 PM" : "at midnight"}
            </span>
            <p>
              Human replies are counted separately from automation. Response metrics exclude automated and system messages; unknown external senders remain in Page totals only.
            </p>
          </div>

          <section aria-label="Selected Page totals" className="report-metric-grid report-metric-grid--six">
            <MetricCard label="Customer conversations" value={formatCount(data.overall.customers)} detail="Conversations with customer activity in the period" />
            <MetricCard label="Inbound messages" value={formatCount(data.overall.inboundMessages)} detail="Received across selected Pages" />
            <MetricCard label="Human replies" value={formatCount(data.overall.humanReplies)} detail={`${formatCount(data.overall.conversationsReplied)} conversations replied to`} />
            <MetricCard label="Unattributed Page replies" value={formatCount(data.overall.unknownPageReplies)} detail="Page totals only; not assigned to staff" />
            <MetricCard label="Response rate" value={formatPercent(data.overall.responseRate)} detail="Conversations with a confirmed human reply" />
            <MetricCard label="Active conversations" value={formatCount(data.items.reduce((total, item) => total + item.activeConversations, 0))} detail="Across selected Pages" />
          </section>

          <div className="report-metric-grid report-metric-grid--three">
            <MetricCard
              label="Typical response wait"
              value={formatDuration(data.overall.response.avgSeconds)}
              detail={`Median ${formatDuration(data.overall.response.medianSeconds)} · P90 ${formatDuration(data.overall.response.p90Seconds)} · max ${formatDuration(data.overall.response.maxSeconds)} · n=${formatCount(data.overall.response.count)}`}
            />
            <MetricCard
              label="First response"
              value={formatDuration(data.overall.firstResponse.avgSeconds)}
              detail={`Median ${formatDuration(data.overall.firstResponse.medianSeconds)} · P90 ${formatDuration(data.overall.firstResponse.p90Seconds)} · max ${formatDuration(data.overall.firstResponse.maxSeconds)} · n=${formatCount(data.overall.firstResponse.count)}`}
            />
            <MetricCard label="Unanswered work" value={formatCount(data.overall.waiting.count)} detail={`Oldest ${formatDuration(data.overall.waiting.oldestSeconds)} · ${formatCount(data.overall.waiting.over24h)} over 24 hours`} />
          </div>

          <Card className="report-panel">
              <ReportSectionHeading title="Reply speed" description={`Completed response waits strictly under each limit · ${formatCount(data.overall.sla.total)} response samples.`} />
            <div className="report-sla-grid">
              <SlaTile label="Under 5 minutes" value={data.overall.sla.within5Minutes} total={data.overall.sla.total} />
              <SlaTile label="Under 15 minutes" value={data.overall.sla.within15Minutes} total={data.overall.sla.total} />
              <SlaTile label="Under 1 hour" value={data.overall.sla.within1Hour} total={data.overall.sla.total} />
            </div>
          </Card>

          <div className="report-chart-grid report-chart-grid--single">
            <Card className="report-panel">
              <ReportSectionHeading title="Hourly activity" description={`Messages grouped by clock hour in ${data.period.timeZone}; the ${data.period.businessDayStartHour === 21 ? "9 PM" : "midnight"} business-day start affects date assignment.`} />
              {data.overall.hourly.length === 0 ? <ReportEmpty title="No hourly activity" /> : (
                <div aria-label="Hourly customer messages and human replies" className="report-chart report-chart--wide" role="img">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.overall.hourly} margin={{ top: 12, right: 18, left: -16, bottom: 4 }}>
                      <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="hour" tick={{ fill: "var(--text-muted)", fontSize: 11 }} tickFormatter={(value: number) => `${String(value).padStart(2, "0")}:00`} />
                      <YAxis allowDecimals={false} tick={{ fill: "var(--text-muted)", fontSize: 11 }} />
                      <Tooltip contentStyle={{ background: "var(--surface-raised)", borderColor: "var(--border)", color: "var(--text)" }} labelFormatter={(value) => `${String(value).padStart(2, "0")}:00`} />
                      <Legend />
                      <Bar dataKey="inboundMessages" name="Customer messages" fill="var(--identity)" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="humanReplies" name="Human replies" fill="#548c6a" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          <Card className="report-panel">
            <ReportSectionHeading title="Page category totals" description="Central Pages, Big 5 Campuses, Local Campus Pages, and any other configured categories." />
            {data.categoryTotals.length === 0 ? <ReportEmpty title="No Page categories" /> : (
              <ScrollArea className="report-table-scroll" orientation="horizontal" viewportProps={{ tabIndex: 0 }}>
                <table className="report-table">
                  <thead><tr><th>Category</th><th>Customers</th><th>Inbound</th><th>Human replies</th><th>Response rate</th></tr></thead>
                  <tbody>{data.categoryTotals.map((category) => <tr key={category.category}><th scope="row">{category.category}</th><td>{formatCount(category.customers)}</td><td>{formatCount(category.inboundMessages)}</td><td>{formatCount(category.humanReplies)}</td><td>{formatPercent(category.responseRate)}</td></tr>)}</tbody>
                </table>
              </ScrollArea>
            )}
          </Card>

          <Card className="report-panel">
            <ReportSectionHeading title="Page detail" description="Page totals, response samples, current waiting work, and sync status." />
            {data.items.length === 0 ? <ReportEmpty title="No Pages in this selection" /> : (
              <ScrollArea className="report-table-scroll" orientation="horizontal" viewportProps={{ tabIndex: 0 }}>
                <table className="report-table report-table--telemetry">
                  <thead><tr><th>Page</th><th>Category</th><th>Customer conversations</th><th>Inbound</th><th>Human replies</th><th>Unknown Page replies</th><th>Response rate</th><th>Typical response avg / median / P90 / max</th><th>First response avg / median / P90 / max</th><th>SLA &lt;5 / 15 / 60 min</th><th>Waiting</th><th>Health</th><th>History</th></tr></thead>
                  <tbody>{data.items.map((page) => <tr key={page.pageId}>
                    <th scope="row">{page.pageName}</th><td>{page.category ?? "Uncategorized"}</td><td>{formatCount(page.customers)}</td><td>{formatCount(page.inboundMessages)}</td><td>{formatCount(page.humanReplies)}</td><td>{formatCount(page.unknownPageReplies)}</td><td>{formatPercent(page.responseRate)}</td>
                    <td>{formatDuration(page.response.avgSeconds)}<small className="report-cell-detail">{formatDuration(page.response.medianSeconds)} / {formatDuration(page.response.p90Seconds)} / {formatDuration(page.response.maxSeconds)} · n={formatCount(page.response.count)}</small></td>
                    <td>{formatDuration(page.firstResponse.avgSeconds)}<small className="report-cell-detail">{formatDuration(page.firstResponse.medianSeconds)} / {formatDuration(page.firstResponse.p90Seconds)} / {formatDuration(page.firstResponse.maxSeconds)} · n={formatCount(page.firstResponse.count)}</small></td>
                    <td>{formatCount(page.sla.within5Minutes)} / {formatCount(page.sla.within15Minutes)} / {formatCount(page.sla.within1Hour)}</td>
                    <td>{formatCount(page.waiting.count)}<small className="report-cell-detail">Oldest {formatDuration(page.waiting.oldestSeconds)} · {formatCount(page.waiting.over24h)} &gt;24h</small></td>
                    <td><PageHealthLabel status={page.connectionStatus} backfillPending={page.backfillPending} /></td>
                    <td>{page.historyComplete ? <span className="report-history-complete">Complete</span> : <span className="report-history-incomplete">Incomplete</span>}</td>
                  </tr>)}</tbody>
                </table>
              </ScrollArea>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function SlaTile({ label, value, total }: { label: string; value: number; total: number }) {
  const ratio = total > 0 ? (value / total) * 100 : 0;
  return (
    <div className="report-sla-tile">
      <span>{label}</span>
      <strong>{formatCount(value)}</strong>
      <span>{formatPercent(ratio)} of completed waits</span>
      <div aria-hidden="true" className="report-sla-track"><span style={{ width: `${Math.min(100, ratio)}%` }} /></div>
    </div>
  );
}
