import { toast } from "sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState, type FormEvent } from "react";
import { useDemoSession } from "../lib/session-context";
import { ApiError, getAgents } from "../lib/api";
import { deleteManagedAccount, getManagedAccountRemovalImpact, listAdminAccounts, regenerateManagedCredentials, updateManagedAccount } from "../lib/user-management-api";
import type { AuthIdentityResponseDto } from "../types/api";
import { ChevronDown, Search } from "lucide-react";
import { AccountEditorDialog } from "./account-editors";
import { Select, SelectItem } from "./ui/select";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { TemporaryCredentialsDialog, type TemporaryCredentials } from "./temporary-credentials-dialog";
import { Card } from "./ui/card";
import "./account-directory.css";

type ManagedAccount = AuthIdentityResponseDto & { role: "ADMIN" | "AGENT"; lastLoginAt?: string | null; lastActivityAt?: string | null };
const adminQueryKey = ["admin-accounts"];
const agentQueryKey = ["agents"];

const accountTimeFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const relativeTimeFormatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const activityUnits = [["day", 86_400], ["hour", 3600], ["minute", 60]] as const;

function AccountTimestamp({ value }: { value?: string | null }) {
  if (!value) return <>Never</>;
  const seconds = Math.max(0, (Date.now() - Date.parse(value)) / 1000);
  const unit = activityUnits.find(([, size]) => seconds >= size);
  return <time dateTime={value} title={accountTimeFormatter.format(new Date(value))}>
    {unit ? relativeTimeFormatter.format(-Math.floor(seconds / unit[1]), unit[0]) : "Just now"}
  </time>;
}

export function AccountDirectory({ canManageAdmins, readOnly }: { canManageAdmins: boolean; readOnly: boolean }) {
  const { user } = useDemoSession();
  const agents = useQuery({ queryKey: agentQueryKey, queryFn: getAgents });
  const admins = useQuery({
    queryKey: adminQueryKey,
    queryFn: listAdminAccounts,
    enabled: canManageAdmins,
  });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("name");
  const [editingId, setEditingId] = useState<string | null>(null);
  const accounts = [
    ...(canManageAdmins ? admins.data ?? [] : []),
    ...(agents.data ?? []).map(({ user }) => user),
  ].filter((user): user is ManagedAccount => user.role === "AGENT" || (canManageAdmins && user.role === "ADMIN"));
  const loading = agents.isPending || (canManageAdmins && admins.isPending);
  const failed = agents.isError || (canManageAdmins && admins.isError);

  const filters: [string, string, (account: ManagedAccount) => boolean][] = [
    ["all", "All", () => true],
    ["admin", "Admins", (account) => account.role === "ADMIN"],
    ["agent", "Agents", (account) => account.role === "AGENT"],
    ["disabled", "Disabled", (account) => !account.isActive],
    ["pending", "Pending", (account) => account.isActive && account.mustChangePassword],
  ];
  const term = search.trim().toLowerCase();
  const matching = accounts.filter((account) =>
    [account.fullName, account.username, account.email].some((value) => value?.toLowerCase().includes(term)),
  );
  const visible = matching.filter(filters.find(([value]) => filter === value)?.[2] ?? (() => true)).sort((left, right) => {
    const activity = (account: ManagedAccount) => Date.parse(account.lastActivityAt || account.lastLoginAt || "") || 0;
    return (sort === "activity" ? activity(right) - activity(left) : 0) ||
      (left.fullName || left.username).localeCompare(right.fullName || right.username);
  });

  return (
    <Card aria-labelledby="managed-accounts-heading" className="account-directory">
      <header>
        <h2 id="managed-accounts-heading">Managed accounts</h2>
        {!loading && !failed && <span className="account-count">{accounts.length}</span>}
      </header>
      {!loading && !failed && accounts.length > 0 && <div className="account-directory-toolbar">
        <label className="account-directory-search">
          <Search size={16} aria-hidden="true" />
          <Input type="search" aria-label="Search accounts" placeholder="Search name, username or email" value={search}
            onChange={(event) => { setSearch(event.target.value); setEditingId(null); }} />
        </label>
        <label className="account-directory-sort">
          <span aria-hidden="true">Sort:</span>
          <Select aria-label="Sort accounts" value={sort} onValueChange={setSort}>
            <SelectItem value="name">Name</SelectItem>
            <SelectItem value="activity">Last active</SelectItem>
          </Select>
        </label>
        <div className="account-directory-filters" role="group" aria-label="Filter accounts">
          {filters.filter(([value]) => value !== "admin" || canManageAdmins).map(([value, label, matches]) => {
            const count = matching.filter(matches).length;
            return (
              <Button key={value} variant="ghost" size="small" aria-pressed={filter === value}
                className={count === 0 ? "account-filter-empty" : undefined}
                onClick={() => { setFilter(value); setEditingId(null); }}>
                {label} <span className="account-filter-count">{count}</span>
              </Button>
            );
          })}
        </div>
      </div>}
      {loading ? <p role="status">Loading accounts…</p> : failed ? (
        <div>
          <p className="form-error" role="alert">Accounts could not be loaded.</p>
          <Button variant="outline" onClick={() => {
            void agents.refetch();
            if (canManageAdmins) void admins.refetch();
          }}>Retry</Button>
        </div>
      ) : accounts.length === 0 ? <p>No accounts to manage yet.</p> : visible.length === 0 ? <p>No accounts match your search and filters.</p> : (
        <>
        <div className="account-directory-columns" aria-hidden="true"><span>Account</span><span>Role</span><span>Status</span><span>Last active</span><span>Action</span></div>
        <ul className="account-directory-list">
          {visible.map((account) => (
            <AccountRow
              account={account}
              editing={editingId === account.id}
              readOnly={readOnly || account.id === user?.id}
              key={account.id}
              onEdit={() => setEditingId(account.id)}
              onClose={() => setEditingId((current) => current === account.id ? null : current)}
              onSaved={(message) => { toast.success(message); }}
            />
          ))}
        </ul>
        </>
      )}
      {!loading && !failed && accounts.length > 0 && (
        <footer className="account-directory-footer" role="status">Showing {visible.length} of {accounts.length} accounts</footer>
      )}
    </Card>
  );
}

function AccountRow({ account, editing, readOnly, onEdit, onClose, onSaved }: {
  account: ManagedAccount;
  editing: boolean;
  readOnly: boolean;
  onEdit: () => void;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [confirmation, setConfirmation] = useState<"disable" | "regenerate" | "delete" | null>(null);
  const [credentials, setCredentials] = useState<TemporaryCredentials | null>(null);
  const [confirmationUsername, setConfirmationUsername] = useState("");
  const [draft, setDraft] = useState<{ firstName: string; lastName: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const panelId = useId();
  const checkingImpact = account.role === "AGENT" && (confirmation === "disable" || confirmation === "delete");
  const impact = useQuery({
    queryKey: ["account-removal-impact", account.id, confirmation],
    queryFn: () => getManagedAccountRemovalImpact(account.id),
    enabled: checkingImpact,
    retry: false,
    gcTime: 0,
  });
  const canConfirm = (!checkingImpact || (impact.isSuccess && !impact.isFetching)) &&
    (confirmation !== "delete" || confirmationUsername.trim().toLowerCase() === account.username.toLowerCase());

  const original = { firstName: account.firstName ?? "", lastName: account.lastName ?? "" };
  const name = draft ?? original;
  const dirty = name.firstName.trim() !== original.firstName || name.lastName.trim() !== original.lastName;

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 2000);
    return () => window.clearTimeout(timer);
  }, [saved]);

  const lifecycle = useMutation({
    mutationFn: async (action: "regenerate" | "delete") => {
      if (action === "regenerate") setCredentials(await regenerateManagedCredentials(account.id));
      else await deleteManagedAccount(account.id);
    },
    onSuccess: (_, action) => {
      setConfirmation(null);
      if (action === "delete") {
        onSaved("Account deleted.");
        onClose();
      }
      void queryClient.invalidateQueries({ queryKey: account.role === "ADMIN" ? adminQueryKey : agentQueryKey });
      if (account.role === "AGENT") void queryClient.invalidateQueries({ queryKey: ["page-agents"] });
    },
  });
  const changes = useMutation({
    mutationFn: (input: Parameters<typeof updateManagedAccount>[2]) =>
      updateManagedAccount(account.id, account.role, input),
    onSuccess: async (_, input) => {
      await queryClient.invalidateQueries({ queryKey: account.role === "ADMIN" ? adminQueryKey : agentQueryKey });
      if (account.role === "AGENT" && "isActive" in input) {
        void queryClient.invalidateQueries({ queryKey: ["page-agents"] });
      }
      onSaved("isActive" in input ? (input.isActive ? "Account enabled." : "Account disabled.") : "Name saved.");
      setConfirmation(null);
      if ("isActive" in input) onClose();
      else {
        setDraft(null);
        setSaved(true);
      }
    },
  });

  const busy = changes.isPending || lifecycle.isPending;

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || busy || readOnly || !name.firstName.trim() || !name.lastName.trim()) return;
    changes.mutate({ firstName: name.firstName.trim(), lastName: name.lastName.trim() });
  }

  const status = !account.isActive ? "Disabled" : account.mustChangePassword ? "Pending onboarding" : "Active";
  const initials = (account.fullName || account.username).split(/[\s._-]+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const actionError = lifecycle.error ?? changes.error;

  return (
    <li className={`account-directory-row${editing ? " is-expanded" : ""}${account.isActive ? "" : " is-disabled"}`}>
      <div className="account-directory-summary">
        <div className="account-directory-identity">
          <span className="account-avatar" aria-hidden="true">{initials}</span>
          <div className="account-directory-identity-copy">
            <strong>{account.fullName || account.username}</strong>
            <div className="account-directory-muted account-directory-contact" title={account.email
              ? `${account.fullName ? `@${account.username}` : "No name set"} · ${account.email}`
              : undefined}>
              {account.fullName ? `@${account.username}` : "No name set"}
              {account.email && ` · ${account.email}`}
            </div>
          </div>
        </div>
        <span className="account-badge account-badge--role">{account.role === "ADMIN" ? "Admin" : "Agent"}</span>
        <span className={`account-badge account-badge--${status === "Active" ? "active" : status === "Disabled" ? "disabled" : "pending"}`}>{status}</span>
        <span className="account-directory-muted account-last-active"><span>Last active</span> <AccountTimestamp value={account.lastActivityAt || account.lastLoginAt} /></span>
        <Button aria-label={`Manage ${account.username}`} aria-expanded={editing} aria-controls={editing ? panelId : undefined}
          disabled={busy || readOnly} variant="outline" size="small" onClick={() => {
            changes.reset();
            lifecycle.reset();
            setDraft(null);
            setSaved(false);
            if (editing) onClose();
            else onEdit();
          }}>Manage <ChevronDown aria-hidden="true" size={15} className={editing ? "account-chevron-open" : undefined} /></Button>
      </div>
      {editing && (
        <div className="account-directory-editor" role="region" aria-label={`Manage ${account.username}`} id={panelId}>
          <section>
            <h3>Profile</h3>
            <form onSubmit={saveName}>
              <label className="form-field">First name<Input name="firstName" value={name.firstName} placeholder="e.g. Jane" maxLength={160} required
                disabled={busy} onChange={(event) => { setSaved(false); setDraft({ ...name, firstName: event.target.value }); }} /></label>
              <label className="form-field">Last name<Input name="lastName" value={name.lastName} placeholder="e.g. Santos" maxLength={160} required
                disabled={busy} onChange={(event) => { setSaved(false); setDraft({ ...name, lastName: event.target.value }); }} /></label>
              <Button className="account-save-name" type="submit" disabled={busy || !dirty || !name.firstName.trim() || !name.lastName.trim()}>
                {changes.isPending && changes.variables && !("isActive" in changes.variables) ? "Saving…" : saved ? "Saved ✓" : "Save name"}
              </Button>
            </form>
          </section>
          <section>
            <h3>Access</h3>
            <div className="account-directory-controls">
              <div className="account-access-action"><Button disabled={busy} variant="outline" onClick={() => {
                changes.reset(); lifecycle.reset();
                if (account.isActive) setConfirmation("disable");
                else changes.mutate({ isActive: true });
              }}>{account.isActive ? "Disable account" : "Enable account"}</Button>
              <small>{account.isActive ? "Blocks sign-in until re-enabled." : "Restores account sign-in."}</small></div>
              <div className="account-access-action">
                <Button disabled={busy} variant="outline" onClick={() => { changes.reset(); lifecycle.reset(); setConfirmation("regenerate"); }}>Reset password</Button>
                <small>Generates a new temporary password.</small>
              </div>
            </div>
          </section>
          <section className="account-danger-zone">
            <h3>Danger zone</h3>
            <Button className="account-delete-button" disabled={busy} variant="outline"
              onClick={() => { changes.reset(); lifecycle.reset(); setConfirmationUsername(""); setConfirmation("delete"); }}>Delete account</Button>
          </section>
          {!confirmation && actionError && <p className="form-error" role="alert">
            {actionError instanceof ApiError ? actionError.message : "The account action failed. Try again."}
          </p>}
        </div>
      )}
      {confirmation && (
        <AccountEditorDialog
          title={confirmation === "delete" ? "Delete account" : confirmation === "regenerate" ? "Reset password" : "Disable account"}
          description={confirmation === "delete"
            ? "Confirm the username to continue."
            : confirmation === "regenerate"
              ? "This replaces the current password with a temporary password and ends all sessions."
              : "This blocks sign-in and ends all sessions."}
          pending={busy} dismissible managed danger={confirmation === "delete"} onCancel={() => { setConfirmation(null); lifecycle.reset(); changes.reset(); }}>
          <form className="add-account-form" onSubmit={(event) => {
            event.preventDefault();
            if (busy || !canConfirm || readOnly) return;
            if (confirmation === "disable") changes.mutate({ isActive: false });
            else lifecycle.mutate(confirmation);
          }}>
            {confirmation === "delete" && <>
              <div className="account-delete-notice">
                <p>You’re about to delete <strong>{account.fullName || account.username}</strong> ({account.username}, {account.role === "ADMIN" ? "Admin" : "Agent"}). This can’t be undone.</p>
                <ul><li>Account access removed</li><li>Sessions ended</li><li>Conversation and audit history retained</li></ul>
              </div>
              {account.isActive && <p className="account-disable-alternative">Need to restore access later?{" "}
                <button type="button" disabled={busy} onClick={() => { lifecycle.reset(); setConfirmation("disable"); }}>Disable the account instead</button>
              </p>}
              <label className="form-field">
                <span>Type <code className="account-username-chip">{account.username}</code> to confirm</span>
                <Input autoComplete="off" aria-label="Confirm username" value={confirmationUsername} disabled={busy}
                  onChange={(event) => setConfirmationUsername(event.target.value)} />
              </label>
            </>}
            {checkingImpact && (
              impact.isError ? (
                <p className="form-error" role="alert">Couldn’t check assigned work.{" "}
                  <button type="button" onClick={() => void impact.refetch()}>Retry</button>
                </p>
              ) : (
                <p className="account-directory-muted" role="status">
                  {impact.isFetching || !impact.data
                    ? "Checking assigned work…"
                    : `${impact.data.openConversations} open ${impact.data.openConversations === 1 ? "conversation" : "conversations"} will be released for reassignment.`}
                </p>
              )
            )}
            {actionError && <p className="form-error" role="alert">
              {actionError instanceof ApiError ? actionError.message : "The account action failed. Try again."}
            </p>}
            <div className="add-account-actions">
              <Button type="button" variant="ghost" disabled={busy} onClick={() => { setConfirmation(null); lifecycle.reset(); changes.reset(); }}>Cancel</Button>
              <Button type="submit" variant={confirmation === "delete" ? "outline" : undefined}
                className={confirmation === "delete" ? "account-delete-button" : undefined}
                disabled={busy || !canConfirm || readOnly}>
                {confirmation === "delete" ? "Confirm delete" : confirmation === "regenerate" ? "Confirm reset" : "Confirm disable"}
              </Button>
            </div>
          </form>
        </AccountEditorDialog>
      )}
      {credentials && <TemporaryCredentialsDialog
        credentials={credentials}
        eyebrow="Temporary credentials regenerated"
        title="Save these sign-in details"
        description="This new temporary password appears only here. Copy and share it securely with the account holder."
        dismissLabel="Done"
        onClose={() => setCredentials(null)}
      />}
    </li>
  );
}
