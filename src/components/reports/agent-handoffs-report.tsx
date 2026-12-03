import { ScrollArea } from "../ui/scroll-area";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Clock3 } from "lucide-react";
import { Link } from "react-router-dom";
import { Card } from "../ui/card";
import { getAgentHandoffs } from "../../lib/reports-api";
import { ReportFilterBar } from "./report-filters";
import { useReportFilters } from "./report-query-state";
import { formatCount, formatDateTime } from "./report-formatters";
import {
  MetricCard,
  ReportEmpty,
  ReportError,
  ReportLoading,
  ReportPeriodNote,
  ReportSectionHeading,
} from "./report-utils";
import "./reports.css";

export function AgentHandoffsReport() {
  const { filters, update } = useReportFilters();
  const query = useQuery({
    queryKey: ["analytics-agent-handoffs", filters],
    queryFn: () => getAgentHandoffs(filters),
  });
  const data = query.data;
  const agents = useMemo(() => {
    const unique = new Map<string, string>();
    data?.byAgent.forEach((agent) => unique.set(agent.agentId, agent.agentName));
    data?.overdueItems.forEach((item) =>
      unique.set(item.originalAgentId, item.originalAgentName),
    );
    return [...unique].map(([agentId, agentName]) => ({ agentId, agentName }));
  }, [data]);

  return (
    <div className="route-screen report-screen">
      <header className="page-heading">
        <p className="eyebrow">Reports</p>
        <h1>Agent Handoffs</h1>
        <p className="page-description">
          Review automatic transfers after an agent missed the saved reply deadline.
        </p>
      </header>
      <ReportFilterBar filters={filters} onChange={update} showAgent agents={agents} />

      {query.isPending ? (
        <ReportLoading label="Loading handoff history…" />
      ) : query.isError || !data ? (
        <ReportError message={query.error instanceof Error ? query.error.message : undefined} />
      ) : (
        <>
          <ReportPeriodNote period={data.period} />
          <p className="report-source-note">
            Only completed AUTO_REASSIGN events with reason REPLY_TIMEOUT appear in the transfer totals. Manual transfers and membership changes are excluded. Overdue work still awaiting a replacement is listed separately.
          </p>
          <div className="report-metric-grid report-metric-grid--three">
            <MetricCard label="Completed timeout handoffs" value={formatCount(data.total)} detail="Counted on the actual transfer date against the original agent" />
            <MetricCard label="Original agents" value={formatCount(data.byAgent.length)} detail="Agents with a completed timeout handoff in this period" />
            <MetricCard label="Overdue awaiting replacement" value={formatCount(data.overdueItems.length)} detail="Not included in completed handoff totals" />
          </div>

          <Card className="report-panel">
            <ReportSectionHeading title="By original agent" description="Each completed timeout is counted once against the agent who owned it when the reply deadline began." />
            {data.byAgent.length === 0 ? <ReportEmpty title="No completed timeout handoffs" message="No automatic reply-timeout transfers match this Page and date selection." /> : (
              <ScrollArea className="report-table-scroll" orientation="horizontal" viewportProps={{ tabIndex: 0 }}>
                <table className="report-table report-table--compact">
                  <thead><tr><th>Original agent</th><th>Completed handoffs</th><th>Filtered view</th></tr></thead>
                  <tbody>{data.byAgent.map((agent) => <tr key={agent.agentId}><th scope="row">{agent.agentName}</th><td>{formatCount(agent.count)}</td><td><button className="report-link-button" onClick={() => update({ agentId: agent.agentId })} type="button">Filter to agent <ArrowUpRight aria-hidden="true" size={14} /></button></td></tr>)}</tbody>
                </table>
              </ScrollArea>
            )}
          </Card>

          {filters.agentId && (
            <p className="report-filter-active">
              Showing handoffs for {agents.find((agent) => agent.agentId === filters.agentId)?.agentName ?? "the selected agent"}. <button onClick={() => update({ agentId: undefined })} type="button">Clear agent filter</button>
            </p>
          )}

          <Card className="report-panel">
            <ReportSectionHeading title="Completed transfers" description="The saved threshold and timestamps remain attached to each handoff even if Page settings change later." />
            {data.items.length === 0 ? <ReportEmpty title="No completed transfers in this view" /> : (
              <ScrollArea className="report-table-scroll" orientation="horizontal" viewportProps={{ tabIndex: 0 }}>
                <table className="report-table report-table--handoffs">
                  <thead><tr><th>Conversation</th><th>Page</th><th>Original agent</th><th>Replacement</th><th>Wait started</th><th>Deadline</th><th>Transferred</th><th>Threshold</th></tr></thead>
                  <tbody>{data.items.map((handoff) => <tr key={handoff.assignmentId}>
                    <th scope="row"><Link className="report-page-link" to={`/inbox/${handoff.conversationId}`}>{handoff.contactName || "Unnamed contact"}<small className="report-cell-detail">Open conversation <ArrowUpRight aria-hidden="true" size={12} /></small></Link></th>
                    <td>{handoff.pageName}</td><td>{handoff.originalAgentName}</td><td>{handoff.replacementAgentName}</td>
                    <td>{formatDateTime(handoff.replyWaitStartedAt, data.period.timeZone)}</td><td>{formatDateTime(handoff.replyDeadlineAt, data.period.timeZone)}</td>
                    <td>{formatDateTime(handoff.actualHandoffAt, data.period.timeZone)}</td><td>{handoff.thresholdHours} hr</td>
                  </tr>)}</tbody>
                </table>
              </ScrollArea>
            )}
          </Card>

          <Card className="report-panel report-overdue-panel">
            <ReportSectionHeading title="Overdue, awaiting replacement" description="These conversations missed their saved deadline but have not yet been transferred to an eligible replacement." />
            {data.overdueItems.length === 0 ? <p className="report-success-note"><Clock3 aria-hidden="true" size={16} /> No overdue conversations are waiting for a replacement.</p> : (
              <ScrollArea className="report-table-scroll" orientation="horizontal" viewportProps={{ tabIndex: 0 }}>
                <table className="report-table report-table--handoffs">
                  <thead><tr><th>Conversation</th><th>Page</th><th>Current/original agent</th><th>Wait started</th><th>Deadline</th><th>Threshold</th></tr></thead>
                  <tbody>{data.overdueItems.map((item) => <tr key={item.conversationId}>
                    <th scope="row"><Link className="report-page-link" to={`/inbox/${item.conversationId}`}>{item.contactName || "Unnamed contact"}<small className="report-cell-detail">Open conversation <ArrowUpRight aria-hidden="true" size={12} /></small></Link></th>
                    <td>{item.pageName}</td><td>{item.originalAgentName}</td><td>{formatDateTime(item.replyWaitStartedAt, data.period.timeZone)}</td><td>{formatDateTime(item.replyDeadlineAt, data.period.timeZone)}</td><td>{item.thresholdHours} hr</td>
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
