import { Check, Gauge, RefreshCw } from "lucide-react";
import { Input } from "./ui/input";
import { updateAgentWorkloadLimit } from "../lib/user-management-api";
import { ScrollArea } from "./ui/scroll-area";
import { Select, SelectItem } from "./ui/select";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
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
import { toast } from "sonner";

type PageMembershipChange = {
  pageId: string;
  shouldBeAssigned: boolean;
};

function WorkloadLimitForm({
  label, savedLimit, disabled, pageName, onSave,
}: {
  label: ReactNode;
  savedLimit: number | null;
  disabled: boolean;
  pageName?: string;
  onSave: (value: number | null) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [edited, setEdited] = useState(false);
  const [badInput, setBadInput] = useState(false);
  const errorId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const failureToast = useRef<string | number>(undefined);
  const value = draft ?? String(savedLimit ?? "");
  const limit = value === "" ? null : Number(value);
  const valid = !badInput && (limit === null
    ? Boolean(pageName)
    : Number.isInteger(limit) && limit >= 1 && limit <= 500);
  const dirty = limit !== savedLimit || !valid;
  const error = !valid && edited;
  const saveLabel = pageName ? "Save Page limit" : "Save workload limit";

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 2000);
    return () => window.clearTimeout(timer);
  }, [saved]);

  useEffect(() => () => {
    if (failureToast.current !== undefined) toast.dismiss(failureToast.current);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEdited(true);
    if (disabled || saving || !dirty || !valid) return;
    setSaving(true);
    if (failureToast.current !== undefined) toast.dismiss(failureToast.current);
    try {
      await onSave(limit);
      setDraft(null);
      setSaved(true);
      toast.success(pageName ? `${pageName}: Page limit saved` : `Workload limit saved: ${limit} active conversations`, {
        description: pageName ? (limit === null ? "Uses the agent-wide limit." : `${limit} active conversations`) : undefined,
        duration: 4500,
      });
    } catch {
      failureToast.current = toast.error(pageName ? `${pageName}: Page limit could not be saved` : "Workload limit could not be saved", {
        duration: Infinity,
        action: { label: "Retry", onClick: () => formRef.current?.requestSubmit() },
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={pageName ? "membership-page-limit" : "routing-capacity-form"} ref={formRef} onSubmit={submit} noValidate>
      {!pageName && <div className="routing-capacity-title"><Gauge size={17} aria-hidden="true" /> Agent-wide workload</div>}
      <div className="routing-capacity-fields">
        <label className="form-field">
          {label}
          <Input type="number" min={1} max={500} step={1} value={value}
            placeholder={pageName ? "No Page limit" : undefined}
            aria-invalid={error || undefined}
            aria-describedby={error ? errorId : undefined}
            disabled={disabled || saving}
            onChange={(event) => {
              setDraft(event.target.value);
              setBadInput(event.target.validity.badInput);
              setEdited(true);
              setSaved(false);
              if (failureToast.current !== undefined) toast.dismiss(failureToast.current);
            }}
          />
          {error && <span id={errorId} className="form-error">Enter a whole number from 1 to 500.</span>}
        </label>
        <Button type="submit" size={pageName ? "small" : undefined} variant={pageName ? "outline" : undefined}
          disabled={disabled || saving || !dirty || !valid}>
          {saving ? "Saving…" : saved ? <><Check aria-hidden="true" size={15} /> Saved</> : saveLabel}
        </Button>
      </div>
    </form>
  );
}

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
  const assignedMemberships = new Map(
    membershipQueries.flatMap((query) =>
      (query.data ?? [])
        .filter(
          (membership) =>
            membership.agentId === selectedAgentId && membership.isEnabled,
        )
        .map((membership) => [membership.pageId, membership] as const),
    ),
  );

  const assignedPageIds = new Set(assignedMemberships.keys());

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
      toast.success("Page assignments saved", { duration: 4500 });
    }
    setPending(false);
  }

  async function saveAgentLimit(limit: number | null) {
    if (limit === null) return;
    setPending(true);
    try {
      await updateAgentWorkloadLimit(selectedAgentId, limit);
      await queryClient.invalidateQueries({ queryKey: ["agents"] });
    } finally {
      setPending(false);
    }
  }

  async function savePageLimit(pageId: string, limit: number | null) {
    setPending(true);
    try {
      await addPageAgentMembership(pageId, { agentId: selectedAgentId, maxActiveConversations: limit });
      await queryClient.invalidateQueries({ queryKey: ["page-agents", pageId] });
    } finally {
      setPending(false);
    }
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
          <h2 id="membership-title">Agent Page assignments</h2>
          <p>Select an agent to set their workload and choose which Pages can route conversations to them.</p>
        </div>
        <Button
          disabled={isDemo || !canManage || pending}
          onClick={() => void reload()}
          variant="outline"
        >
          <RefreshCw aria-hidden="true" size={15} /> Reload assignments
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
        <div className="membership-editor" aria-busy={pending}>
          <div className="routing-agent-controls">
            <label className="form-field membership-agent-field" htmlFor="membership-agent">
              <span>Agent</span>
              <Select
                id="membership-agent"
                onValueChange={(value) => {
                  setSelectedAgentId(value);
                  setError("");
                }}
                value={selectedAgentId}
                disabled={pending || agents.length === 0}
              >
                {agents.length === 0 ? <SelectItem value="">No agents available</SelectItem> : null}
                {agents.map((agent) => (
                  <SelectItem key={agent.userId} value={agent.userId}>
                    {(agent.user.fullName?.trim() || agent.user.username) +
                      (agent.user.isActive ? "" : " · Disabled")}
                  </SelectItem>
                ))}
              </Select>
            </label>
            {selectedAgent && (
              <WorkloadLimitForm
                key={selectedAgentId}
                label="Active conversation limit across Pages"
                savedLimit={selectedAgent.maxActiveConversations}
                disabled={pending}
                onSave={saveAgentLimit}
              />
            )}
          </div>

          {selectedAgent && !selectedAgent.user.isActive && (
            <p className="account-status-note" role="status">
              This account is disabled. You can remove existing Page assignments, but it cannot be assigned to new Pages.
            </p>
          )}

          <fieldset className="membership-picker" disabled={selectionDisabled}>
            <legend>Page assignments and limits</legend>
            <p className="routing-page-help">Leave a Page limit blank to use only the agent-wide limit.</p>
            <div className="membership-picker-toolbar">
              <label className="form-field membership-search-field" htmlFor="membership-page-search">
                <span className="sr-only">Search Pages by name or ID</span>
                <Input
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
              <ScrollArea className="membership-page-scroll">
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
                        {assigned && (
                          <WorkloadLimitForm
                            key={selectedAgentId}
                            label={<>Page limit <span className="sr-only">for {page.name}</span></>}
                            pageName={page.name}
                            savedLimit={assignedMemberships.get(page.id)?.maxActiveConversations ?? null}
                            disabled={selectionDisabled || !selectedAgent?.user.isActive}
                            onSave={(limit) => savePageLimit(page.id, limit)}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </ScrollArea>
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
        </div>
      ) : null}
    </Card>
  );
}
