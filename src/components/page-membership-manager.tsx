import { useMemo, useState } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addPageAgentMembership,
  getAgents,
  getFacebookPages,
  getPageAgentMemberships,
  removePageAgentMembership,
} from "../lib/api";
import { useDemoSession } from "../lib/session-context";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

type PageMembershipChange = {
  pageId: string;
  shouldBeAssigned: boolean;
};

export function PageMembershipManager() {
  const { user, isDemo } = useDemoSession();
  const queryClient = useQueryClient();
  const canManage = user?.role === "ADMIN" || user?.role === "SUPER_ADMIN";
  const pagesQuery = useQuery({
    queryKey: ["facebook-pages"],
    queryFn: getFacebookPages,
    enabled: canManage && !isDemo,
  });
  const agentsQuery = useQuery({
    queryKey: ["agents"],
    queryFn: getAgents,
    enabled: canManage && !isDemo,
  });
  const pages = useMemo(() => pagesQuery.data ?? [], [pagesQuery.data]);
  const membershipQueries = useQueries({
    queries: pages.map((page) => ({
      queryKey: ["page-agents", page.id],
      queryFn: () => getPageAgentMemberships(page.id),
      enabled: canManage && !isDemo,
    })),
  });
  const [selectedAgentIdState, setSelectedAgentId] = useState("");
  const [pageSearch, setPageSearch] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const agents = agentsQuery.data ?? [];
  const selectedAgentId = agents.some((agent) => agent.userId === selectedAgentIdState)
    ? selectedAgentIdState
    : agents[0]?.userId ?? "";
  const selectedAgent = agents.find((agent) => agent.userId === selectedAgentId);
  const visiblePages = useMemo(() => {
    const search = pageSearch.trim().toLocaleLowerCase();
    if (!search) return pages;
    return pages.filter(
      (page) =>
        page.name.toLocaleLowerCase().includes(search) ||
        page.metaPageId.toLocaleLowerCase().includes(search) ||
        page.id.toLocaleLowerCase().includes(search),
    );
  }, [pageSearch, pages]);
  const isMembershipLoading = membershipQueries.some((query) => query.isPending);
  const hasMembershipError = membershipQueries.some((query) => query.isError);
  const assignedPageIds = new Set(
    membershipQueries.flatMap((query) =>
      (query.data ?? [])
        .filter(
          (membership) =>
            membership.agentId === selectedAgentId && membership.isEnabled,
        )
        .map((membership) => membership.pageId),
    ),
  );

  async function reload() {
    setError("");
    await Promise.all([
      pagesQuery.refetch(),
      agentsQuery.refetch(),
      ...membershipQueries.map((query) => query.refetch()),
    ]);
  }

  async function applyChanges(changes: PageMembershipChange[]) {
    if (!selectedAgent || isDemo || !canManage || pending || !changes.length) return;
    setError("");
    setNotice("");
    setPending(true);
    const outcomes = await Promise.allSettled(
      changes.map(({ pageId, shouldBeAssigned }) =>
        shouldBeAssigned
          ? addPageAgentMembership(pageId, { agentId: selectedAgent.userId })
          : removePageAgentMembership(pageId, selectedAgent.userId),
      ),
    );
    await Promise.all(
      pages.map((page) =>
        queryClient.invalidateQueries({ queryKey: ["page-agents", page.id] }),
      ),
    );
    if (outcomes.some((outcome) => outcome.status === "rejected")) {
      setError("Some Page assignments could not be saved. Reload to verify the current assignments.");
    } else {
      setNotice("Page assignments saved.");
    }
    setPending(false);
  }

  async function togglePage(pageId: string, checked: boolean) {
    await applyChanges([{ pageId, shouldBeAssigned: checked }]);
  }

  async function selectVisible() {
    await applyChanges(
      visiblePages
        .filter(
          (page) =>
            !assignedPageIds.has(page.id) &&
            selectedAgent?.user.isActive,
        )
        .map((page) => ({ pageId: page.id, shouldBeAssigned: true })),
    );
  }

  async function clearAll() {
    await applyChanges(
      pages
        .filter((page) => assignedPageIds.has(page.id))
        .map((page) => ({ pageId: page.id, shouldBeAssigned: false })),
    );
  }

  const isLoading = pagesQuery.isPending || agentsQuery.isPending;
  const hasLoadError = pagesQuery.isError || agentsQuery.isError;
  const selectionDisabled =
    isDemo ||
    !canManage ||
    !selectedAgent ||
    pending ||
    isLoading ||
    isMembershipLoading ||
    hasMembershipError;

  return (
    <Card className="membership-card" as="section" aria-labelledby="membership-title">
      <div className="membership-heading">
        <div>
          <p className="eyebrow">Page access</p>
          <h2 id="membership-title">Agent Page assignments</h2>
          <p>Choose which Facebook Pages each agent can work in.</p>
        </div>
        <Button
          disabled={isDemo || !canManage || pending}
          onClick={() => void reload()}
          variant="outline"
        >
          Reload assignments
        </Button>
      </div>

      {isDemo && (
        <p className="demo-action-notice" role="status">
          Preview mode. Sign in with an Admin or Super Admin account to change Page assignments.
        </p>
      )}

      {isLoading && !isDemo ? (
        <p className="account-status-note" role="status">Loading agents and Pages…</p>
      ) : hasLoadError && !isDemo ? (
        <div className="membership-message">
          <p className="form-error" role="alert">Agent Page assignments could not be loaded.</p>
          <Button onClick={() => void reload()} variant="outline">Retry</Button>
        </div>
      ) : !isDemo ? (
        <div className="membership-editor">
          <label className="form-field membership-agent-field" htmlFor="membership-agent">
            <span>Agent</span>
            <select
              id="membership-agent"
              onChange={(event) => {
                setSelectedAgentId(event.target.value);
                setError("");
                setNotice("");
              }}
              value={selectedAgentId}
            >
              {agents.length === 0 ? <option value="">No agents available</option> : null}
              {agents.map((agent) => (
                <option key={agent.userId} value={agent.userId}>
                  {(agent.user.fullName?.trim() || agent.user.username) +
                    (agent.user.isActive ? "" : " · Disabled")}
                </option>
              ))}
            </select>
          </label>

          {selectedAgent && !selectedAgent.user.isActive && (
            <p className="account-status-note" role="status">
              This account is disabled. You can remove existing Page assignments, but it cannot be assigned to new Pages.
            </p>
          )}

          <fieldset className="membership-picker" disabled={selectionDisabled}>
            <legend>Pages this agent can work in</legend>
            <div className="membership-picker-toolbar">
              <label className="form-field membership-search-field" htmlFor="membership-page-search">
                <span className="sr-only">Search Pages by name or ID</span>
                <input
                  id="membership-page-search"
                  onChange={(event) => setPageSearch(event.target.value)}
                  placeholder="Search Pages by name or ID"
                  type="search"
                  value={pageSearch}
                />
              </label>
              <div className="membership-picker-actions">
                <Button
                  disabled={
                    selectionDisabled ||
                    !selectedAgent?.user.isActive ||
                    !visiblePages.some((page) => !assignedPageIds.has(page.id))
                  }
                  onClick={() => void selectVisible()}
                  type="button"
                  variant="ghost"
                >
                  Select visible
                </Button>
                <Button
                  disabled={selectionDisabled || assignedPageIds.size === 0}
                  onClick={() => void clearAll()}
                  type="button"
                  variant="ghost"
                >
                  Clear
                </Button>
                <span className="membership-count" aria-live="polite">
                  {assignedPageIds.size} assigned
                </span>
              </div>
            </div>

            {isMembershipLoading ? (
              <p className="account-status-note membership-inline-message" role="status">
                Loading this agent’s Page assignments…
              </p>
            ) : hasMembershipError ? (
              <div className="membership-message membership-inline-message">
                <p className="form-error" role="alert">Page assignments could not be loaded.</p>
                <p className="account-status-note">Use Reload assignments above to try again.</p>
              </div>
            ) : pages.length === 0 ? (
              <p className="account-status-note membership-inline-message">
                No Facebook Pages are available for assignment yet.
              </p>
            ) : visiblePages.length === 0 ? (
              <p className="account-status-note membership-inline-message">
                No Pages match this search.
              </p>
            ) : (
              <ul className="membership-page-list">
                {visiblePages.map((page) => {
                  const assigned = assignedPageIds.has(page.id);
                  const disabledAgentCannotAdd =
                    Boolean(selectedAgent && !selectedAgent.user.isActive) && !assigned;
                  return (
                    <li key={page.id}>
                      <label className="membership-page-option">
                        <input
                          checked={assigned}
                          disabled={disabledAgentCannotAdd}
                          onChange={(event) => void togglePage(page.id, event.target.checked)}
                          type="checkbox"
                        />
                        <span className="membership-page-copy">
                          <strong>{page.name}</strong>
                          <small>{page.category || "Uncategorized"} · ID {page.metaPageId}</small>
                        </span>
                        <span className={page.isActive ? "membership-page-status" : "membership-page-status is-inactive"}>
                          {page.isActive ? "Active" : "Inactive"}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </fieldset>

          {agents.length === 0 && (
            <p className="account-status-note" role="status">
              No agent accounts are available to assign to Pages.
            </p>
          )}

          {selectedAgent && assignedPageIds.size === 0 && !isMembershipLoading && !hasMembershipError && (
            <p className="account-status-note" role="status">
              This agent currently has no Page assignments. They will not receive Page conversations until a Page is selected.
            </p>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          {notice && <p className="form-notice" role="status">{notice}</p>}
          {pending && <p className="account-status-note" role="status">Saving Page assignments…</p>}
        </div>
      ) : null}
    </Card>
  );
}
