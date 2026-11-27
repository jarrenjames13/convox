import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  checkPageConnection,
  createPageConfiguration,
  getPageConfigurations,
  setPageActive,
  updatePageConfiguration,
} from "../lib/api";
import { useDemoSession } from "../lib/session-context";
import type { PageConfigurationResponseDto } from "../types/api";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

const DEFAULT_TIME_ZONE = "Asia/Manila";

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
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    let candidate = targetWallTime;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const parts = Object.fromEntries(
        formatter
          .formatToParts(new Date(candidate))
          .filter((part) => part.type !== "literal")
          .map((part) => [part.type, Number(part.value)]),
      );
      const representedWallTime = Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second,
      );
      const correction = representedWallTime - candidate;
      if (correction === 0) break;
      candidate -= correction;
    }
    return new Date(candidate);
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
  const [metaPageId, setMetaPageId] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [conversationStartDate, setConversationStartDate] = useState("");
  const [timeZone, setTimeZone] = useState(DEFAULT_TIME_ZONE);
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
  const isBackfillMove = useMemo(() => {
    if (!selectedPage || !proposedCutoff) return false;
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
  }, [proposedCutoff, selectedPage]);

  function clearFeedback() {
    setFormError("");
    setNotice("");
    setActionError("");
  }

  function startNewPage() {
    setSelectedId(null);
    setMetaPageId("");
    setName("");
    setCategory("");
    setConversationStartDate("");
    setTimeZone(DEFAULT_TIME_ZONE);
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
          conversationStartDate,
          timeZone: timeZone.trim(),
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
        setAccessToken("");
        setBackfillConfirmed(false);
        setNotice("Page settings saved. The access token was not returned to the browser.");
      } else {
        const created = await createPageConfiguration({
          metaPageId: metaPageId.trim(),
          name: name.trim(),
          ...(category.trim() ? { category: category.trim() } : {}),
          conversationStartDate,
          timeZone: timeZone.trim(),
          accessToken: accessToken.trim(),
        });
        setSelectedId(created.id);
        setMetaPageId(created.metaPageId);
        setName(created.name);
        setCategory(created.category ?? "");
        setConversationStartDate(created.conversationStartDate ?? "");
        setTimeZone(created.timeZone || DEFAULT_TIME_ZONE);
        setAccessToken("");
        setNotice("Facebook Page added. Its access token was not returned to the browser.");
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
      setNotice(
        result.verified
          ? "Connection verified."
          : "Connection check completed. Review the status above.",
      );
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
      await refreshPages();
      setNotice(isActive ? "Page activated." : "Page deactivated.");
    } catch {
      setActionError("The Page status could not be changed. Try again.");
      await refreshPages();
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
              {proposedCutoff
                ? `Effective cutoff preview: ${new Intl.DateTimeFormat(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "UTC",
                  }).format(proposedCutoff)} UTC.`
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
