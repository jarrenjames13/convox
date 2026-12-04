import { ScrollArea } from "./ui/scroll-area";
import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  checkPageConnection,
  createPageConfiguration,
  getPageConfigurations,
  getPageHistorySyncRuns,
  getPageWebhookFailures,
  replayPageHistorySyncRun,
  replayPageWebhookFailure,
  requestPageHistorySync,
  setPageActive,
  updatePageConfiguration,
} from "../lib/api";
import { useDemoSession } from "../lib/session-context";
import type {
  PageConfigurationResponseDto,
  PageHistorySyncMode,
  PageHistorySyncRunListResponseDto,
  PageHistorySyncRunResponseDto,
  PageHistorySyncStatus,
} from "../types/api";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

const DEFAULT_TIME_ZONE = "Asia/Manila";
const ACTIVE_SYNC_STATUSES = new Set<PageHistorySyncStatus>([
  "QUEUED",
  "RUNNING",
  "COOLDOWN",
]);

function formatDateTime(value: string | null) {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not available"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

function startOfDayInZone(date: string, timeZone: string): Date | null {
  if (!date) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const targetWallTime = Date.UTC(year, month - 1, day);

  try {
    const formatter = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const wallTimeAt = (instant: number) => {
      const parts = Object.fromEntries(
        formatter
          .formatToParts(new Date(instant))
          .filter((part) => part.type !== "literal")
          .map((part) => [part.type, Number(part.value)]),
      );
      return Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second,
      );
    };
    const offsets = new Set<number>();
    for (let hours = -36; hours <= 36; hours += 6) {
      const probe = targetWallTime + hours * 3_600_000;
      offsets.add(wallTimeAt(probe) - probe);
    }
    const candidates = [...offsets]
      .map((offset) => targetWallTime - offset)
      .filter((instant) => wallTimeAt(instant) === targetWallTime);

    // A clock change can repeat midnight. Use the earlier instant, as the API does.
    return candidates.length ? new Date(Math.min(...candidates)) : null;
  } catch {
    return null;
  }
}

function isValidTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone }).format();
    return true;
  } catch {
    return false;
  }
}

function currentDateInTimeZone(timeZone: string) {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      })
        .formatToParts(new Date())
        .map(({ type, value }) => [type, value]),
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  } catch {
    return "";
  }
}

function statusLabel(status: PageConfigurationResponseDto["connectionStatus"]) {
  switch (status) {
    case "HEALTHY":
      return "Connected";
    case "UNHEALTHY":
      return "Connection problem";
    case "UNCHECKED":
      return "Not checked yet";
    case "UNCONFIGURED":
      return "Not configured";
  }
}

function statusClass(status: PageConfigurationResponseDto["connectionStatus"]) {
  return `page-health page-health--${status.toLowerCase()}`;
}

function syncModeLabel(mode: PageHistorySyncMode) {
  switch (mode) {
    case "INITIAL_BACKFILL":
      return "Initial backfill";
    case "BACKFILL":
      return "History backfill";
    case "RECONCILIATION":
      return "Reconciliation";
    case "FULL_HISTORY_VERIFICATION":
      return "Full history verification";
  }
}

function syncStatusLabel(status: PageHistorySyncStatus) {
  switch (status) {
    case "QUEUED":
      return "Queued";
    case "RUNNING":
      return "Running";
    case "COOLDOWN":
      return "Waiting to retry";
    case "COMPLETED":
      return "Completed";
    case "PARTIAL":
      return "Partial";
    case "FAILED":
      return "Failed";
  }
}

function syncStatusClass(status: PageHistorySyncStatus) {
  return `page-sync-status page-sync-status--${status.toLowerCase()}`;
}

function pageSyncIsActive(run: PageHistorySyncRunResponseDto) {
  return ACTIVE_SYNC_STATUSES.has(run.status);
}

function syncContinuationMessage(run: PageHistorySyncRunResponseDto) {
  if (run.status === "FAILED") {
    return "More history remains. Replay this run to continue.";
  }
  if (run.status === "PARTIAL") {
    return "More history remains. Continue the sync to finish this import.";
  }
  if (run.status === "RUNNING") return "The worker is processing this batch.";
  if (run.status === "COOLDOWN") return "The worker will retry from the saved checkpoint.";
  return "The next batch is queued.";
}

export function FacebookPagesSettingsPage() {
  const { user, isDemo } = useDemoSession();
  const queryClient = useQueryClient();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const pagesQuery = useQuery({
    queryKey: ["page-configurations"],
    queryFn: getPageConfigurations,
    enabled: isSuperAdmin && !isDemo,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedPage = pagesQuery.data?.find((page) => page.id === selectedId);
  const syncRunsQuery = useQuery({
    queryKey: ["page-history-sync-runs", selectedPage?.id],
    queryFn: () => getPageHistorySyncRuns(selectedPage!.id),
    enabled: Boolean(selectedPage && isSuperAdmin && !isDemo),
    refetchInterval: (query) =>
      query.state.data?.some(pageSyncIsActive) ? 3000 : false,
    refetchIntervalInBackground: false,
  });
  const webhookFailuresQuery = useQuery({
    queryKey: ["page-webhook-failures", selectedPage?.id],
    queryFn: () => getPageWebhookFailures(selectedPage!.id),
    enabled: Boolean(selectedPage && isSuperAdmin && !isDemo),
  });
  const [metaPageId, setMetaPageId] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [conversationStartDate, setConversationStartDate] = useState("");
  const [timeZone, setTimeZone] = useState(DEFAULT_TIME_ZONE);
  const [humanAgentEnabled, setHumanAgentEnabled] = useState(false);
  const [accessToken, setAccessToken] = useState("");
  const [backfillConfirmed, setBackfillConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingAction, setPendingAction] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");

  const proposedCutoff = useMemo(
    () =>
      isValidTimeZone(timeZone)
        ? startOfDayInZone(conversationStartDate, timeZone)
        : null,
    [conversationStartDate, timeZone],
  );
  const latestStartDate = currentDateInTimeZone(timeZone);
  const initialBackfillComplete = Boolean(
    syncRunsQuery.data?.some(
      (run) =>
        run.mode === "INITIAL_BACKFILL" && run.status === "COMPLETED",
    ),
  );
  const pendingSyncRun = Boolean(
    syncRunsQuery.data?.some(pageSyncIsActive),
  );
  const requestedHistoryMode: PageHistorySyncMode | null = selectedPage
    ? selectedPage.backfillPending
      ? "BACKFILL"
      : initialBackfillComplete
        ? null
        : "INITIAL_BACKFILL"
    : null;
  const canRunSync = Boolean(
    selectedPage &&
      !isDemo &&
      isSuperAdmin &&
      selectedPage.isActive &&
      selectedPage.hasCredentials &&
      selectedPage.cutoffAt &&
      syncRunsQuery.isSuccess &&
      !pendingSyncRun &&
      pendingAction === "" &&
      !saving,
  );
  const cutoffSettingsChanged = Boolean(
    selectedPage &&
    (conversationStartDate !== selectedPage.conversationStartDate ||
      timeZone.trim() !== (selectedPage.timeZone?.trim() || DEFAULT_TIME_ZONE)),
  );
  const savedCutoff = selectedPage?.cutoffAt ? new Date(selectedPage.cutoffAt) : null;
  const cutoffPreview =
    !cutoffSettingsChanged && savedCutoff && !Number.isNaN(savedCutoff.getTime())
      ? savedCutoff
      : proposedCutoff;
  const isBackfillMove = useMemo(() => {
    if (!selectedPage || !proposedCutoff || !cutoffSettingsChanged) return false;
    const previousCutoff = selectedPage.cutoffAt
      ? new Date(selectedPage.cutoffAt)
      : selectedPage.conversationStartDate && selectedPage.timeZone
        ? startOfDayInZone(
            selectedPage.conversationStartDate,
            selectedPage.timeZone,
          )
        : null;
    return Boolean(
      previousCutoff &&
        !Number.isNaN(previousCutoff.getTime()) &&
        proposedCutoff.getTime() < previousCutoff.getTime(),
    );
  }, [cutoffSettingsChanged, proposedCutoff, selectedPage]);

  function clearFeedback() {
    setFormError("");
    setActionError("");
    setNotice("");
  }

  function startNewPage() {
    setSelectedId(null);
    setMetaPageId("");
    setName("");
    setCategory("");
    setConversationStartDate("");
    setTimeZone(DEFAULT_TIME_ZONE);
    setHumanAgentEnabled(false);
    setAccessToken("");
    setBackfillConfirmed(false);
    clearFeedback();
  }

  function selectPage(page: PageConfigurationResponseDto) {
    setSelectedId(page.id);
    setMetaPageId(page.metaPageId);
    setName(page.name);
    setCategory(page.category ?? "");
    setConversationStartDate(page.conversationStartDate ?? "");
    setTimeZone(page.timeZone || DEFAULT_TIME_ZONE);
    setHumanAgentEnabled(page.humanAgentEnabled);
    setAccessToken("");
    setBackfillConfirmed(false);
    clearFeedback();
  }

  async function refreshPages() {
    await queryClient.invalidateQueries({ queryKey: ["page-configurations"] });
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    if (isDemo || !isSuperAdmin) {
      setFormError("Sign in with a Super Admin account to manage Page settings.");
      return;
    }
    if (!isValidTimeZone(timeZone.trim())) {
      setFormError("Enter a valid IANA time zone, such as Asia/Manila.");
      return;
    }
    if (!conversationStartDate || !proposedCutoff) {
      setFormError("Choose a conversation start date and valid time zone.");
      return;
    }
    if (latestStartDate && conversationStartDate > latestStartDate) {
      setFormError("Conversation start date cannot be in the future.");
      return;
    }
    if (isBackfillMove && !backfillConfirmed) {
      setFormError("Confirm the backward cutoff move before saving.");
      return;
    }
    if (!selectedPage && !accessToken.trim()) {
      setFormError("Enter a Page access token to configure this Page.");
      return;
    }

    setSaving(true);
    try {
      if (selectedPage) {
        const input = {
          name: name.trim(),
          category: category.trim(),
          ...(cutoffSettingsChanged ? { conversationStartDate, timeZone: timeZone.trim() } : {}),
          humanAgentEnabled,
          ...(accessToken.trim() ? { accessToken: accessToken.trim() } : {}),
          ...(isBackfillMove ? { confirmBackfill: true } : {}),
        };
        const updated = await updatePageConfiguration(selectedPage.id, input);
        setSelectedId(updated.id);
        setMetaPageId(updated.metaPageId);
        setName(updated.name);
        setCategory(updated.category ?? "");
        setConversationStartDate(updated.conversationStartDate ?? "");
        setTimeZone(updated.timeZone || DEFAULT_TIME_ZONE);
        setHumanAgentEnabled(updated.humanAgentEnabled);
        setAccessToken("");
        setBackfillConfirmed(false);
        toast.success("Page settings saved", { description: updated.name });
      } else {
        const created = await createPageConfiguration({
          metaPageId: metaPageId.trim(),
          name: name.trim(),
          ...(category.trim() ? { category: category.trim() } : {}),
          conversationStartDate,
          timeZone: timeZone.trim(),
          humanAgentEnabled,
          accessToken: accessToken.trim(),
        });
        setSelectedId(created.id);
        setMetaPageId(created.metaPageId);
        setName(created.name);
        setCategory(created.category ?? "");
        setConversationStartDate(created.conversationStartDate ?? "");
        setTimeZone(created.timeZone || DEFAULT_TIME_ZONE);
        setHumanAgentEnabled(created.humanAgentEnabled);
        setAccessToken("");
        toast.success("Facebook Page added", { description: created.name });
      }
      await refreshPages();
    } catch {
      setFormError("Page settings could not be saved. Check the values and try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleConnectionCheck() {
    if (!selectedPage || isDemo || !isSuperAdmin) return;
    setActionError("");
    setNotice("");
    setPendingAction("connection");
    try {
      const result = await checkPageConnection(selectedPage.id);
      await refreshPages();
      if (result.verified) {
        setNotice("Connection verified.");
      } else {
        setActionError(result.message);
      }
    } catch {
      setActionError("The connection check could not be completed. Try again.");
      await refreshPages();
    } finally {
      setPendingAction("");
    }
  }

  async function handleActiveChange(isActive: boolean) {
    if (!selectedPage || isDemo || !isSuperAdmin) return;
    setActionError("");
    setNotice("");
    setPendingAction("active");
    try {
      await setPageActive(selectedPage.id, { isActive });
      await Promise.all([
        refreshPages(),
        queryClient.invalidateQueries({ queryKey: ["facebook-pages"] }),
      ]);
      setNotice(isActive ? "Page activated." : "Page deactivated.");
    } catch {
      setActionError("The Page status could not be changed. Try again.");
      await refreshPages();
    } finally {
      setPendingAction("");
    }
  }

  function cacheSyncRun(pageId: string, run: PageHistorySyncRunResponseDto) {
    queryClient.setQueryData<PageHistorySyncRunListResponseDto>(
      ["page-history-sync-runs", pageId],
      (current) =>
        [run, ...(current ?? []).filter((existing) => existing.id !== run.id)].slice(
          0,
          10,
        ),
    );
  }

  async function refreshPageDiagnostics(pageId: string) {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["page-history-sync-runs", pageId],
      }),
      queryClient.invalidateQueries({
        queryKey: ["page-webhook-failures", pageId],
      }),
      refreshPages(),
    ]);
  }

  async function handleStartSync(mode: PageHistorySyncMode) {
    if (
      !selectedPage ||
      !canRunSync ||
      isDemo ||
      !isSuperAdmin
    ) {
      return;
    }
    clearFeedback();
    const pageId = selectedPage.id;
    setPendingAction(`sync:${mode}`);
    try {
      const run = await requestPageHistorySync(pageId, mode);
      cacheSyncRun(pageId, run);
      await refreshPageDiagnostics(pageId);
      setNotice(`${syncModeLabel(mode)} queued. Progress will update automatically.`);
    } catch {
      setActionError(
        "The Page history sync could not be started. Confirm the Page is active and configured, then try again.",
      );
      await refreshPageDiagnostics(pageId);
    } finally {
      setPendingAction("");
    }
  }

  async function handleReplaySync(run: PageHistorySyncRunResponseDto) {
    if (
      !selectedPage ||
      isDemo ||
      !isSuperAdmin ||
      !selectedPage.isActive ||
      !selectedPage.hasCredentials ||
      !selectedPage.cutoffAt ||
      (run.mode === "BACKFILL" && !selectedPage.backfillPending) ||
      run.status !== "FAILED" ||
      pendingSyncRun ||
      pendingAction !== ""
    ) {
      return;
    }
    clearFeedback();
    const pageId = selectedPage.id;
    setPendingAction(`sync-replay:${run.id}`);
    try {
      const replayed = await replayPageHistorySyncRun(pageId, run.id);
      cacheSyncRun(pageId, replayed);
      await refreshPageDiagnostics(pageId);
      setNotice(`${syncModeLabel(run.mode)} replay queued.`);
    } catch {
      setActionError("The failed sync could not be replayed. Refresh the history and try again.");
      await refreshPageDiagnostics(pageId);
    } finally {
      setPendingAction("");
    }
  }

  async function handleReplayWebhook(receiptId: string) {
    if (
      !selectedPage ||
      isDemo ||
      !isSuperAdmin ||
      !selectedPage.isActive ||
      pendingAction !== ""
    ) {
      return;
    }
    clearFeedback();
    const pageId = selectedPage.id;
    setPendingAction(`webhook-replay:${receiptId}`);
    try {
      await replayPageWebhookFailure(pageId, receiptId);
      await queryClient.invalidateQueries({
        queryKey: ["page-webhook-failures", pageId],
      });
      setNotice("Webhook event replay accepted.");
    } catch {
      setActionError("The failed webhook event could not be replayed. Refresh the list and try again.");
      await queryClient.invalidateQueries({
        queryKey: ["page-webhook-failures", pageId],
      });
    } finally {
      setPendingAction("");
    }
  }

  return (
    <div className="route-screen">
      <header className="page-heading">
        <p className="eyebrow">Super Admin settings</p>
        <h1>Facebook Pages</h1>
        <p className="page-description">
          Configure Page connections, history cutoffs, and import health. Page
          access tokens are write-only and never displayed after saving.
        </p>
      </header>

      {isDemo && (
        <p className="demo-action-notice" role="status">
          Preview mode. Sign in with a Super Admin account to manage Page settings.
        </p>
      )}

      <div className="page-settings-grid">
        <Card className="page-settings-list" as="section" aria-labelledby="configured-pages-title">
          <div className="page-settings-list-heading">
            <div>
              <p className="eyebrow">Page catalog</p>
              <h2 id="configured-pages-title">Configured Pages</h2>
            </div>
            <Button disabled={isDemo || !isSuperAdmin} onClick={startNewPage} variant="outline">
              Add Page
            </Button>
          </div>

          {pagesQuery.isPending && !isDemo ? (
            <p className="account-status-note" role="status">Loading Page settings…</p>
          ) : pagesQuery.isError && !isDemo ? (
            <div className="page-query-error">
              <p className="form-error" role="alert">Page settings could not be loaded.</p>
              <Button onClick={() => void pagesQuery.refetch()} variant="outline">Retry</Button>
            </div>
          ) : pagesQuery.data?.length ? (
            <ul className="page-settings-list-items">
              {pagesQuery.data.map((page) => (
                <li key={page.id}>
                  <button
                    aria-current={selectedId === page.id ? "true" : undefined}
                    className={`page-settings-list-item${selectedId === page.id ? " is-selected" : ""}`}
                    onClick={() => selectPage(page)}
                    type="button"
                  >
                    <span className="page-settings-list-copy">
                      <strong>{page.name}</strong>
                      <small>{page.metaPageId}</small>
                    </span>
                    <span className={statusClass(page.connectionStatus)}>
                      {statusLabel(page.connectionStatus)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="account-status-note">No Facebook Pages are configured yet.</p>
          )}
        </Card>

        <Card className="page-settings-editor" as="section" aria-labelledby="page-editor-title">
          <div className="page-settings-editor-heading">
            <p className="eyebrow">{selectedPage ? "Page configuration" : "New connection"}</p>
            <h2 id="page-editor-title">{selectedPage ? selectedPage.name : "Add a Facebook Page"}</h2>
          </div>

          {selectedPage && (
            <div className="page-health-panel" aria-label="Page connection status">
              <div className="page-health-row">
                <span className={statusClass(selectedPage.connectionStatus)}>
                  {statusLabel(selectedPage.connectionStatus)}
                </span>
                <span className={selectedPage.isActive ? "page-active-state is-active" : "page-active-state"}>
                  {selectedPage.isActive ? "Active" : "Inactive"}
                </span>
                {selectedPage.backfillPending && (
                  <span className="page-active-state is-pending">Backfill pending</span>
                )}
              </div>
              <dl className="page-health-details">
                <div><dt>Credentials</dt><dd>{selectedPage.hasCredentials ? "Configured" : "Not configured"}</dd></div>
                <div><dt>Last connection check</dt><dd>{formatDateTime(selectedPage.lastConnectionCheckAt)}</dd></div>
                <div><dt>Last successful sync</dt><dd>{formatDateTime(selectedPage.lastSyncAt)}</dd></div>
                <div><dt>Effective cutoff</dt><dd>{formatDateTime(selectedPage.cutoffAt)}</dd></div>
                <div><dt>Human Agent window</dt><dd>{selectedPage.humanAgentEnabled ? "Enabled" : "Disabled"}</dd></div>
              </dl>
              <div className="page-health-actions">
                <Button
                  disabled={isDemo || !isSuperAdmin || pendingAction !== "" || !selectedPage.hasCredentials}
                  onClick={() => void handleConnectionCheck()}
                  variant="outline"
                >
                  {pendingAction === "connection" ? "Checking…" : "Check connection"}
                </Button>
                <Button
                  disabled={
                    isDemo ||
                    !isSuperAdmin ||
                    pendingAction !== "" ||
                    (!selectedPage.isActive &&
                      (!selectedPage.hasCredentials ||
                        selectedPage.connectionStatus !== "HEALTHY" ||
                        !selectedPage.conversationStartDate ||
                        !selectedPage.timeZone))
                  }
                  onClick={() => void handleActiveChange(!selectedPage.isActive)}
                  variant={selectedPage.isActive ? "outline" : "default"}
                >
                  {pendingAction === "active"
                    ? "Updating…"
                    : selectedPage.isActive
                      ? "Deactivate Page"
                      : "Activate Page"}
                </Button>
              </div>
            </div>
          )}

          {selectedPage && (
            <section className="page-history-panel" aria-labelledby="page-history-title">
              <div className="page-operations-heading">
                <div>
                  <p className="eyebrow">History and recovery</p>
                  <h3 id="page-history-title">Page history sync</h3>
                </div>
                {syncRunsQuery.isFetching && !syncRunsQuery.isPending && (
                  <span className="account-status-note" role="status">Updating…</span>
                )}
              </div>

              <div className="page-sync-actions">
                {requestedHistoryMode && (
                  <Button
                    disabled={!canRunSync || syncRunsQuery.isPending}
                    onClick={() => void handleStartSync(requestedHistoryMode)}
                  >
                    {pendingAction === `sync:${requestedHistoryMode}`
                      ? "Starting…"
                      : requestedHistoryMode === "BACKFILL"
                        ? "Continue history backfill"
                        : "Start initial backfill"}
                  </Button>
                )}
                <Button
                  disabled={!canRunSync || syncRunsQuery.isPending}
                  onClick={() => void handleStartSync("RECONCILIATION")}
                  variant="outline"
                >
                  {pendingAction === "sync:RECONCILIATION"
                    ? "Starting…"
                    : "Run reconciliation"}
                </Button>
                <Button
                  disabled={!canRunSync || syncRunsQuery.isPending}
                  onClick={() => void handleStartSync("FULL_HISTORY_VERIFICATION")}
                  variant="outline"
                >
                  {pendingAction === "sync:FULL_HISTORY_VERIFICATION"
                    ? "Starting…"
                    : "Verify full history"}
                </Button>
              </div>

              <p className="page-sync-note">
                Full history verification scans from the configured conversation start date, imports missing messages, and updates history coverage.
              </p>
              {selectedPage.backfillPending && (
                <p className="page-sync-note" role="status">
                  Backfill stays pending until the earlier history import completes. Reconciliation recovers missed live messages separately.
                </p>
              )}
              {!selectedPage.isActive && (
                <p className="page-sync-note">Activate this Page before requesting a sync.</p>
              )}
              {selectedPage.isActive && !selectedPage.hasCredentials && (
                <p className="page-sync-note">Add a Page access token before requesting a sync.</p>
              )}
              {selectedPage.isActive && !selectedPage.cutoffAt && (
                <p className="page-sync-note">Set a conversation start date before requesting a sync.</p>
              )}
              {pendingSyncRun && (
                <p className="page-sync-note" role="status">
                  A sync is already queued or running for this Page.
                </p>
              )}

              {syncRunsQuery.isPending ? (
                <p className="account-status-note" role="status">Loading recent sync activity…</p>
              ) : syncRunsQuery.isError ? (
                <div className="page-query-error">
                  <p className="form-error" role="alert">Recent sync activity could not be loaded.</p>
                  <Button onClick={() => void syncRunsQuery.refetch()} variant="outline">Retry</Button>
                </div>
              ) : syncRunsQuery.data?.length ? (
                <ScrollArea className="page-sync-scroll">
                  <ol className="page-sync-list" aria-label="Recent Page history sync runs">
                    {syncRunsQuery.data.map((run) => (
                      <li className="page-sync-item" key={run.id}>
                        <div className="page-sync-item-heading">
                          <strong>{syncModeLabel(run.mode)}</strong>
                          <span className={syncStatusClass(run.status)}>{syncStatusLabel(run.status)}</span>
                        </div>
                        <time dateTime={run.startedAt ?? run.createdAt}>
                          {formatDateTime(run.startedAt ?? run.createdAt)}
                        </time>
                        {pageSyncIsActive(run) && (
                          <span className="page-sync-note">
                            Last worker update <time dateTime={run.updatedAt}>{formatDateTime(run.updatedAt)}</time>
                          </span>
                        )}
                        <dl className="page-sync-metrics">
                          <div><dt>Meta result batches</dt><dd>{run.pagesScanned}</dd></div>
                          <div><dt>Conversations scanned</dt><dd>{run.conversationsScanned}</dd></div>
                          <div><dt>Conversations imported</dt><dd>{run.conversationsImported}</dd></div>
                          <div><dt>Messages imported</dt><dd>{run.messagesImported}</dd></div>
                          <div><dt>Messages skipped</dt><dd>{run.messagesSkipped}</dd></div>
                          <div><dt>Attempts</dt><dd>{run.attempts}</dd></div>
                        </dl>
                        {run.hasMore && (
                          <p className="page-sync-note">{syncContinuationMessage(run)}</p>
                        )}
                        {run.lastErrorCode && (
                          <p className="page-sync-error-code">Failure code: {run.lastErrorCode}</p>
                        )}
                        {run.status === "FAILED" && (
                          <Button
                            disabled={
                              isDemo ||
                              !isSuperAdmin ||
                              !selectedPage.isActive ||
                              !selectedPage.hasCredentials ||
                              !selectedPage.cutoffAt ||
                              (run.mode === "BACKFILL" && !selectedPage.backfillPending) ||
                              pendingAction !== "" ||
                              pendingSyncRun
                            }
                            onClick={() => void handleReplaySync(run)}
                            size="small"
                            variant="outline"
                          >
                            {pendingAction === `sync-replay:${run.id}` ? "Queueing replay…" : "Replay failed sync"}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ol>
                </ScrollArea>
              ) : (
                <p className="account-status-note">No history sync has been requested for this Page.</p>
              )}

              <div className="page-webhook-section">
                <div className="page-operations-heading">
                  <div>
                    <h3>Failed webhook events</h3>
                    <p className="account-status-note">
                      Review delivery attempts and replay events that failed processing. Message content is not shown.
                    </p>
                  </div>
                  <Button
                    disabled={webhookFailuresQuery.isFetching || pendingAction !== ""}
                    onClick={() => void webhookFailuresQuery.refetch()}
                    size="small"
                    variant="outline"
                  >
                    {webhookFailuresQuery.isFetching ? "Refreshing…" : "Refresh"}
                  </Button>
                </div>

                {webhookFailuresQuery.isPending ? (
                  <p className="account-status-note" role="status">Loading failed webhook events…</p>
                ) : webhookFailuresQuery.isError ? (
                  <div className="page-query-error">
                    <p className="form-error" role="alert">Failed webhook events could not be loaded.</p>
                    <Button onClick={() => void webhookFailuresQuery.refetch()} variant="outline">Retry</Button>
                  </div>
                ) : webhookFailuresQuery.data?.length ? (
                  <ScrollArea className="page-sync-scroll">
                    <ol className="page-sync-list page-webhook-list" aria-label="Failed webhook events">
                      {webhookFailuresQuery.data.map((receipt) => (
                        <li className="page-sync-item page-webhook-item" key={receipt.id}>
                          <div className="page-sync-item-heading">
                            <strong>Webhook event</strong>
                            <span className="page-sync-status page-sync-status--failed">Failed</span>
                          </div>
                          <dl className="page-sync-metrics">
                            <div><dt>Event time</dt><dd>{formatDateTime(receipt.eventTimestamp)}</dd></div>
                            <div><dt>Received</dt><dd>{formatDateTime(receipt.receivedAt)}</dd></div>
                            <div><dt>Attempts</dt><dd>{receipt.attempts}</dd></div>
                          </dl>
                          {receipt.lastErrorCode && (
                            <p className="page-sync-error-code">Failure code: {receipt.lastErrorCode}</p>
                          )}
                          <Button
                            disabled={
                              isDemo ||
                              !isSuperAdmin ||
                              !selectedPage.isActive ||
                              pendingAction !== ""
                            }
                            onClick={() => void handleReplayWebhook(receipt.id)}
                            size="small"
                            variant="outline"
                          >
                            {pendingAction === `webhook-replay:${receipt.id}` ? "Queueing replay…" : "Replay failed event"}
                          </Button>
                        </li>
                      ))}
                    </ol>
                  </ScrollArea>
                ) : (
                  <p className="account-status-note">No failed webhook events for this Page.</p>
                )}
              </div>
            </section>
          )}

          {actionError && <p className="form-error" role="alert">{actionError}</p>}

          {notice && <p className="form-notice" role="status">{notice}</p>}

          <form className="page-settings-form" onSubmit={(event) => void handleSave(event)}>
            {!selectedPage && (
              <label className="form-field" htmlFor="page-meta-id">
                <span>Facebook Page ID</span>
                <input
                  autoComplete="off"
                  id="page-meta-id"
                  maxLength={128}
                  onChange={(event) => setMetaPageId(event.target.value)}
                  required
                  value={metaPageId}
                />
              </label>
            )}
            {selectedPage && (
              <div className="page-id-field">
                <span>Facebook Page ID</span>
                <code>{metaPageId}</code>
                <small className="field-hint">The Page ID is permanent after setup.</small>
              </div>
            )}
            <label className="form-field" htmlFor="page-name">
              <span>Page name</span>
              <input
                id="page-name"
                maxLength={200}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </label>
            <label className="form-field" htmlFor="page-category">
              <span>Category <small className="optional-label">Optional</small></span>
              <input
                id="page-category"
                maxLength={160}
                onChange={(event) => setCategory(event.target.value)}
                value={category}
              />
            </label>
            <div className="page-settings-form-row">
              <label className="form-field" htmlFor="page-start-date">
                <span>Conversation start date</span>
                <input
                  id="page-start-date"
                  onChange={(event) => {
                    setConversationStartDate(event.target.value);
                    setBackfillConfirmed(false);
                  }}
                  required
                  type="date"
                  value={conversationStartDate}
                  max={latestStartDate || undefined}
                />
                <small className="field-hint">
                  Inclusive from midnight in this Page’s time zone. Future
                  dates are unavailable.
                </small>
              </label>
              <label className="form-field" htmlFor="page-time-zone">
                <span>Time zone</span>
                <input
                  autoComplete="off"
                  id="page-time-zone"
                  onChange={(event) => {
                    setTimeZone(event.target.value);
                    setBackfillConfirmed(false);
                  }}
                  placeholder="Asia/Manila"
                  required
                  value={timeZone}
                />
                <small className="field-hint">Use an IANA name, for example Asia/Manila.</small>
              </label>
            </div>
            <p className="page-cutoff-preview" role="status">
              {cutoffPreview
                ? `Effective cutoff preview: ${new Intl.DateTimeFormat(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "UTC",
                  }).format(cutoffPreview)} UTC.`
                : "Enter a valid date and IANA time zone to preview the UTC cutoff."}
            </p>
            {isBackfillMove && (
              <label className="backfill-confirmation">
                <input
                  checked={backfillConfirmed}
                  onChange={(event) => setBackfillConfirmed(event.target.checked)}
                  type="checkbox"
                />
                <span>
                  <strong>This moves the cutoff backward.</strong>
                  <small>Additional history becomes eligible and requires an explicit backfill.</small>
                </span>
              </label>
            )}
            <label className="human-agent-setting" htmlFor="human-agent-enabled">
              <input
                checked={humanAgentEnabled}
                id="human-agent-enabled"
                onChange={(event) => setHumanAgentEnabled(event.target.checked)}
                type="checkbox"
              />
              <span>
                <strong>Enable the Human Agent reply window for this Page</strong>
                <small>
                  Only enable this after Meta grants the Convox app Human Agent permission. It allows manual, non-promotional support replies tagged HUMAN_AGENT from 24 hours through 7 days after the customer’s latest message.
                </small>
              </span>
            </label>
            <label className="form-field" htmlFor="page-access-token">
              <span>Page access token</span>
              <input
                autoComplete="new-password"
                id="page-access-token"
                onChange={(event) => setAccessToken(event.target.value)}
                placeholder={selectedPage?.hasCredentials ? "Leave blank to keep the current token" : "Enter a Page access token"}
                required={!selectedPage && !isDemo}
                type="password"
                value={accessToken}
              />
              <small className="field-hint">
                {selectedPage?.hasCredentials
                  ? "This field is blank because saved tokens are write-only. Enter a new token only to rotate it."
                  : "The server validates and stores this credential. It is never sent back to the browser."}
              </small>
            </label>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <Button disabled={saving || isDemo || !isSuperAdmin} type="submit">
              {saving ? "Saving Page…" : selectedPage ? "Save Page settings" : "Add Page"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
