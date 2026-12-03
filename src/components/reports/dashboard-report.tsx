import { ScrollArea } from "../ui/scroll-area";
import { useMemo, useState } from "react";
import { Activity, ArrowRight, Clock3, MessageCircle, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "../ui/card";
import { getAnalyticsOverview } from "../../lib/reports-api";
import type { ReportByPage } from "../../types/reports";
import { ReportFilterBar } from "./report-filters";
import { buildHandoffsUrl, useReportFilters } from "./report-query-state";
import { formatCount, formatDuration } from "./report-formatters";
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

type SortField = "pageName" | "activeConversations" | "inboundMessages" | "humanReplies" | "queueCount";

export function DashboardReport() {
  const { filters, update } = useReportFilters();
  const [pageSearch, setPageSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("pageName");
  const [sortAscending, setSortAscending] = useState(true);
  const query = useQuery({
    queryKey: ["analytics-overview", filters],
    queryFn: () => getAnalyticsOverview(filters),
  });

  const byPage = useMemo(() => {
    const search = pageSearch.trim().toLocaleLowerCase();
    return [...(query.data?.byPage ?? [])]
      .filter((page) => page.pageName.toLocaleLowerCase().includes(search))
      .sort((a, b) => {
        const left = a[sortField];
        const right = b[sortField];
        const comparison = typeof left === "number" && typeof right === "number"
          ? left - right
          : String(left).localeCompare(String(right));
        return sortAscending ? comparison : -comparison;
      });
  }, [pageSearch, query.data?.byPage, sortAscending, sortField]);

  function sortBy(field: SortField) {
    if (sortField === field) setSortAscending((value) => !value);
    else {
      setSortField(field);
      setSortAscending(field === "pageName");
    }
  }

  const data = query.data;
  return (
    <div className="route-screen report-screen">
      <header className="page-heading">
        <p className="eyebrow">Overview</p>
        <h1>Dashboard</h1>
        <p className="page-description">
          Messenger activity, response times, and the live needs-reply queue across your Pages.
        </p>
      </header>

      <ReportFilterBar filters={filters} onChange={update} />

      {query.isPending ? (
        <ReportLoading label="Loading Dashboard metrics…" />
      ) : query.isError || !data ? (
        <ReportError message={query.error instanceof Error ? query.error.message : undefined} />
      ) : (
        <>
          <ReportPeriodNote period={data.period} />
          {!data.period.historyComplete && (
            <p className="report-caveat">
              Some Pages have incomplete imported history. First-response metrics use only conversations with available history.
            </p>
          )}
          <div className="report-source-note">
            <Activity aria-hidden="true" size={17} />
            <p>
              Metrics use stored Messenger history. Automated replies are shown separately; unverified Page senders are not attributed to staff or included in response timing.
            </p>
          </div>

          <section aria-label="Period activity" className="report-metric-grid">
            <MetricCard label="Active conversations" value={formatCount(data.totals.activeConversations)} icon={<Users size={17} />} detail="Conversations with activity in this period" />
            <MetricCard label="Customer messages" value={formatCount(data.totals.inboundMessages)} icon={<MessageCircle size={17} />} detail="Received during the selected dates" />
            <MetricCard label="Confirmed human replies" value={formatCount(data.totals.humanReplies)} icon={<Activity size={17} />} detail={`${formatCount(data.totals.convoxReplies)} from Convox · ${formatCount(data.totals.externalReplies)} verified external · ${formatCount(data.totals.automatedReplies)} automated separately`} />
            <MetricCard label="Average first response" value={formatDuration(data.totals.avgFirstResponseSeconds)} icon={<Clock3 size={17} />} detail={`${formatCount(data.totals.firstResponseCount)} samples · median ${formatDuration(data.totals.medianFirstResponseSeconds)}`} />
          </section>

          <section aria-label="Current needs human reply queue" className="report-queue-grid">
            <MetricCard label="Needs human reply" value={formatCount(data.totals.needsHumanReply)} detail="Live queue, independent of date range" />
            <MetricCard label="Waiting at least 24 hours" value={formatCount(data.totals.waiting24h)} detail={`Oldest wait: ${formatDuration(data.totals.oldestWaitingSeconds)}`} />
            <MetricCard label="Outside Meta reply window" value={formatCount(data.totals.outsideReplyWindow)} detail="Sending is blocked until eligibility changes" />
            <MetricCard label="Unassigned conversations" value={formatCount(data.totals.unassignedConversations)} detail="Visible to supervisors for routing" />
          </section>

          <Card className="report-handoff-card">
            <div>
              <span className="report-handoff-icon"><ArrowRight aria-hidden="true" size={18} /></span>
              <div>
                <p className="report-card-kicker">Automatic timeout transfers</p>
                <h2>{formatCount(data.totals.timeoutHandoffs)}</h2>
                <p>Completed handoffs during this period and Page selection.</p>
              </div>
            </div>
            <Link className="button button--outline" to={buildHandoffsUrl(filters)}>
              Review handoffs <ArrowRight aria-hidden="true" size={15} />
            </Link>
          </Card>

          <div className="report-chart-grid">
            <Card className="report-panel">
              <ReportSectionHeading title="Daily activity" description="Customer messages received and confirmed human replies by reply date." />
              {data.daily.length === 0 ? <ReportEmpty title="No daily activity" /> : (
                <div aria-label="Daily inbound messages and human replies" className="report-chart" role="img">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.daily} margin={{ top: 12, right: 12, left: -20, bottom: 4 }}>
                      <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" tick={{ fill: "var(--text-muted)", fontSize: 11 }} tickFormatter={(value: string) => value.slice(5)} />
                      <YAxis allowDecimals={false} tick={{ fill: "var(--text-muted)", fontSize: 11 }} />
                      <Tooltip contentStyle={{ background: "var(--surface-raised)", borderColor: "var(--border)", color: "var(--text)" }} />
                      <Legend />
                      <Bar dataKey="inboundMessages" name="Customer messages" fill="var(--identity)" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="humanReplies" name="Human replies" fill="#548c6a" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
            <Card className="report-panel">
              <ReportSectionHeading title="Response-time distribution" description={`${formatCount(data.totals.responseCount)} completed response waits · pooled across selected Pages.`} />
              <div className="report-response-summary">
                <div><span>Average</span><strong>{formatDuration(data.totals.avgResponseSeconds)}</strong></div>
                <div><span>Median</span><strong>{formatDuration(data.totals.medianResponseSeconds)}</strong></div>
                <div><span>P90</span><strong>{formatDuration(data.totals.p90ResponseSeconds)}</strong></div>
                <div><span>Maximum</span><strong>{formatDuration(data.totals.maxResponseSeconds)}</strong></div>
              </div>
              <div className="report-response-sla">
                <span>Under 5 min <strong>{formatCount(data.totals.sla.within5Minutes)}</strong></span>
                <span>Under 15 min <strong>{formatCount(data.totals.sla.within15Minutes)}</strong></span>
                <span>Under 1 hr <strong>{formatCount(data.totals.sla.within1Hour)}</strong></span>
              </div>
              <div aria-label="Response time distribution" className="report-range-list">
                {[
                  ["Under 5 min", data.responseRanges.under5Minutes],
                  ["5–15 min", data.responseRanges.minutes5To15],
                  ["15–60 min", data.responseRanges.minutes15To60],
                  ["1–4 hr", data.responseRanges.hours1To4],
                  ["4–24 hr", data.responseRanges.hours4To24],
                  ["24 hr or more", data.responseRanges.over24Hours],
                ].map(([label, value]) => (
                  <div className="report-range-row" key={String(label)}>
                    <span>{label}</span>
                    <strong>{formatCount(Number(value))}</strong>
                    <span className="report-range-track"><span style={{ width: `${Math.min(100, data.totals.responseCount ? (Number(value) / data.totals.responseCount) * 100 : 0)}%` }} /></span>
                  </div>
                ))}
              </div>
              <p className="report-chart-note">Automated and system messages are excluded from response samples. Only waits completed within seven days are included.</p>
            </Card>
          </div>

          <Card className="report-panel">
            <ReportSectionHeading
              title="By Page"
              description="Period totals plus the current queue and Page connection health."
              actions={<label className="report-inline-search"><span className="sr-only">Search Pages</span><input onChange={(event) => setPageSearch(event.target.value)} placeholder="Search Pages" value={pageSearch} /></label>}
            />
            {byPage.length === 0 ? <ReportEmpty title="No matching Pages" /> : (
              <ScrollArea className="report-table-scroll" orientation="horizontal" viewportProps={{ tabIndex: 0 }}>
                <table className="report-table">
                  <thead><tr>
                    <SortableHeader active={sortField === "pageName"} ascending={sortAscending} label="Page" onClick={() => sortBy("pageName")} />
                    <SortableHeader active={sortField === "activeConversations"} ascending={sortAscending} label="Active" onClick={() => sortBy("activeConversations")} />
                    <SortableHeader active={sortField === "inboundMessages"} ascending={sortAscending} label="Inbound" onClick={() => sortBy("inboundMessages")} />
                    <SortableHeader active={sortField === "humanReplies"} ascending={sortAscending} label="Human replies" onClick={() => sortBy("humanReplies")} />
                    <th>First response</th><th>Avg / median response</th><th>Unknown Page sends</th>
                    <SortableHeader active={sortField === "queueCount"} ascending={sortAscending} label="Needs reply" onClick={() => sortBy("queueCount")} />
                    <th>Page health</th>
                  </tr></thead>
                  <tbody>{byPage.map((page) => <PageRow key={page.pageId} page={page} filters={filters} />)}</tbody>
                </table>
              </ScrollArea>
            )}
          </Card>

          <Card className="report-panel">
            <ReportSectionHeading title="Agent workload and replies" description="Current assigned work with replies attributed to the recorded Convox sender." />
            {data.workload.length === 0 ? <ReportEmpty title="No agent replies in this period" /> : (
              <ScrollArea className="report-table-scroll" orientation="horizontal" viewportProps={{ tabIndex: 0 }}>
                <table className="report-table">
                  <thead><tr><th>Agent</th><th>Current assigned</th><th>Period replies</th><th>Avg response</th><th>Median response</th><th>Samples</th></tr></thead>
                  <tbody>{data.workload.map((agent) => <tr key={agent.agentId}><th scope="row">{agent.agentName}</th><td>{formatCount(agent.currentAssigned)}</td><td>{formatCount(agent.periodReplies)}</td><td>{formatDuration(agent.avgResponseSeconds)}</td><td>{formatDuration(agent.medianResponseSeconds)}</td><td>{formatCount(agent.responseCount)}</td></tr>)}</tbody>
                </table>
              </ScrollArea>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function SortableHeader({ label, onClick, active, ascending }: { label: string; onClick: () => void; active: boolean; ascending: boolean }) {
  return <th aria-sort={active ? (ascending ? "ascending" : "descending") : "none"}><button className="report-sort-button" onClick={onClick} type="button">{label}<span aria-hidden="true">{active ? (ascending ? "↑" : "↓") : "↕"}</span></button></th>;
}

function PageRow({ page, filters }: { page: ReportByPage; filters: ReturnType<typeof useReportFilters>["filters"] }) {
  const params = new URLSearchParams({ from: filters.from, to: filters.to, timeZone: filters.timeZone });
  params.set("pageIds", page.pageId);
  return <tr>
    <th scope="row"><Link className="report-page-link" to={`/reports/page-telemetry?${params.toString()}`}>{page.pageName}</Link></th>
    <td>{formatCount(page.activeConversations)}</td><td>{formatCount(page.inboundMessages)}</td><td>{formatCount(page.humanReplies)}</td>
    <td>{formatDuration(page.avgFirstResponseSeconds)}<small className="report-cell-detail">Median {formatDuration(page.medianFirstResponseSeconds)} · n={formatCount(page.firstResponseCount)}</small></td><td>{formatDuration(page.avgResponseSeconds)} / {formatDuration(page.medianResponseSeconds)}<small className="report-cell-detail">n={formatCount(page.responseCount)}</small></td><td>{formatCount(page.unknownPageReplies)}</td><td>{formatCount(page.queueCount)}{page.queueOldestSeconds !== null ? <small className="report-cell-detail">Oldest {formatDuration(page.queueOldestSeconds)}</small> : null}</td>
    <td><PageHealthLabel status={page.connectionStatus} backfillPending={page.backfillPending} /></td>
  </tr>;
}
