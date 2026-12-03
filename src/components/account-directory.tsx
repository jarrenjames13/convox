import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ApiError, getAgents } from "../lib/api";
import { listAdminAccounts, updateManagedAccount } from "../lib/user-management-api";
import type { AuthIdentityResponseDto } from "../types/api";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import "./account-directory.css";

type ManagedAccount = AuthIdentityResponseDto & { role: "ADMIN" | "AGENT" };
const adminQueryKey = ["admin-accounts"];
const agentQueryKey = ["agents"];

export function AccountDirectory({ canManageAdmins }: { canManageAdmins: boolean }) {
  const agents = useQuery({ queryKey: agentQueryKey, queryFn: getAgents });
  const admins = useQuery({
    queryKey: adminQueryKey,
    queryFn: listAdminAccounts,
    enabled: canManageAdmins,
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const accounts = [
    ...(canManageAdmins ? admins.data ?? [] : []),
    ...(agents.data ?? []).map(({ user }) => user),
  ].filter((user): user is ManagedAccount => user.role === "AGENT" || (canManageAdmins && user.role === "ADMIN"));
  const loading = agents.isPending || (canManageAdmins && admins.isPending);
  const failed = agents.isError || (canManageAdmins && admins.isError);

  return (
    <Card aria-labelledby="managed-accounts-heading" className="account-directory">
      <header>
        <h2 id="managed-accounts-heading">Managed accounts</h2>
        <p>{canManageAdmins ? "Manage Admins and Agents." : "Manage Agent accounts."}</p>
      </header>
      {notice && <p className="form-notice" role="status">{notice}</p>}
      {loading ? <p role="status">Loading accounts…</p> : failed ? (
        <div>
          <p className="form-error" role="alert">Accounts could not be loaded.</p>
          <Button variant="outline" onClick={() => {
            void agents.refetch();
            if (canManageAdmins) void admins.refetch();
          }}>Retry</Button>
        </div>
      ) : accounts.length === 0 ? <p>No accounts to manage yet.</p> : (
        <ul className="account-directory-list">
          {accounts.map((account) => (
            <AccountRow
              account={account}
              editing={editingId === account.id}
              key={account.id}
              onEdit={() => { setNotice(""); setEditingId(account.id); }}
              onClose={() => setEditingId((current) => current === account.id ? null : current)}
              onSaved={setNotice}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}

function AccountRow({ account, editing, onEdit, onClose, onSaved }: {
  account: ManagedAccount;
  editing: boolean;
  onEdit: () => void;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [confirmDisable, setConfirmDisable] = useState(false);
  const changes = useMutation({
    mutationFn: (input: Parameters<typeof updateManagedAccount>[2]) =>
      updateManagedAccount(account.id, account.role, input),
    onSuccess: async (_, input) => {
      await queryClient.invalidateQueries({ queryKey: account.role === "ADMIN" ? adminQueryKey : agentQueryKey });
      if (account.role === "AGENT" && "isActive" in input) {
        void queryClient.invalidateQueries({ queryKey: ["page-agents"] });
      }
      onSaved("isActive" in input ? (input.isActive ? "Account enabled." : "Account disabled.") : "Name updated.");
      setConfirmDisable(false);
      onClose();
    },
  });

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    changes.mutate({
      firstName: String(form.get("firstName") ?? "").trim(),
      lastName: String(form.get("lastName") ?? "").trim(),
    });
  }

  return (
    <li className="account-directory-row">
      <div className="account-directory-summary">
        <div>
          <strong>{account.fullName || account.username}</strong>
          {account.fullName && <div className="account-directory-muted">{account.username}</div>}
          {account.email && <div className="account-directory-muted">{account.email}</div>}
        </div>
        <div className="account-directory-controls">
          <span>{account.role === "ADMIN" ? "Admin" : "Agent"}</span>
          <span className="account-directory-muted">
            {!account.isActive ? "Disabled" : account.mustChangePassword ? "Pending onboarding" : "Active"}
          </span>
          <Button
            aria-label={`Manage ${account.username}`}
            disabled={changes.isPending}
            variant="outline"
            onClick={() => {
              changes.reset();
              setConfirmDisable(false);
              if (editing) onClose();
              else onEdit();
            }}
          >{editing ? "Close" : "Manage"}</Button>
        </div>
      </div>
      {editing && (
        <div className="account-directory-editor">
          <form onSubmit={saveName}>
            <label className="form-field">First name<input name="firstName" defaultValue={account.firstName ?? ""} maxLength={160} required /></label>
            <label className="form-field">Last name<input name="lastName" defaultValue={account.lastName ?? ""} maxLength={160} required /></label>
            <Button type="submit" disabled={changes.isPending}>Save name</Button>
          </form>
          <div className="account-directory-controls">
            {confirmDisable && <span>Disable sign-in and end this account’s sessions?</span>}
            <Button
              disabled={changes.isPending}
              variant="outline"
              onClick={() => {
                if (account.isActive && !confirmDisable) setConfirmDisable(true);
                else changes.mutate({ isActive: !account.isActive });
              }}
            >{!account.isActive ? "Enable account" : confirmDisable ? "Confirm disable" : "Disable account"}</Button>
            {confirmDisable && <Button variant="ghost" disabled={changes.isPending} onClick={() => setConfirmDisable(false)}>Cancel</Button>}
          </div>
          {changes.isError && (
            <p className="form-error" role="alert">
              {changes.error instanceof ApiError ? changes.error.message : "The account could not be updated. Try again."}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
