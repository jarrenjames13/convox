import { useCallback, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, createAdmin, createAgent } from "../lib/api";
import { useDemoSession } from "../lib/session-context";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { AccountDirectory } from "./account-directory";
import {
  TemporaryCredentialsDialog,
  type TemporaryCredentials,
} from "./temporary-credentials-dialog";

type CreatedAccount = {
  accountType: "agent" | "admin";
  credentials: TemporaryCredentials;
};

function describeError(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

export function UserManagementPage() {
  const { user, isDemo } = useDemoSession();
  const queryClient = useQueryClient();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const [pending, setPending] = useState<"agent" | "admin" | null>(null);
  const [agentError, setAgentError] = useState("");
  const [adminError, setAdminError] = useState("");
  const [createdAccount, setCreatedAccount] = useState<CreatedAccount | null>(null);

  const closeCredentials = useCallback(() => {
    setCreatedAccount(null);
  }, []);

  async function handleCreateAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAgentError("");
    if (isDemo) {
      setAgentError("Role preview only. Sign in with an authenticated account to create users.");
      return;
    }

    const form = event.currentTarget;
    const username = String(new FormData(form).get("agentUsername") ?? "").trim();
    setPending("agent");
    try {
      const result = await createAgent({ username });
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
      form.reset();
      setCreatedAccount({ accountType: "agent", credentials: result.credentials });
    } catch (error) {
      setAgentError(describeError(error, "The agent account could not be created. Try again."));
    } finally {
      setPending(null);
    }
  }

  async function handleCreateAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAdminError("");
    if (isDemo) {
      setAdminError("Role preview only. Sign in with an authenticated account to create users.");
      return;
    }

    const form = event.currentTarget;
    const username = String(new FormData(form).get("adminUsername") ?? "").trim();
    setPending("admin");
    try {
      const result = await createAdmin({ username });
      void queryClient.invalidateQueries({ queryKey: ["admin-accounts"] });
      form.reset();
      setCreatedAccount({ accountType: "admin", credentials: result.credentials });
    } catch (error) {
      setAdminError(describeError(error, "The admin account could not be created. Try again."));
    } finally {
      setPending(null);
    }
  }

  const accountInput = (
    id: string,
    label: string,
    name: string,
    describedBy: string,
  ) => (
    <label className="form-field" htmlFor={id}>
      <span>{label}</span>
      <input
        autoComplete="off"
        aria-describedby={describedBy}
        id={id}
        maxLength={64}
        minLength={2}
        name={name}
        pattern={String.raw`[A-Za-z0-9._\-]+`}
        placeholder="jane.agent"
        required
      />
      <small className="field-hint" id={describedBy}>
        Use 2–64 letters, numbers, dots, underscores, or hyphens.
      </small>
    </label>
  );

  return (
    <div className="route-screen user-management-page">
      <header className="page-heading">
        <p className="eyebrow">Administration</p>
        <h1>User management</h1>
        <p className="page-description">
          Create accounts, update names, and manage account access.
        </p>
      </header>

      {isDemo && (
        <p className="demo-action-notice" role="status">
          Role preview only. Sign in with an authenticated account to create users.
        </p>
      )}

      <div className="team-account-grid">
        <Card className="team-account-card" as="section" aria-labelledby="create-agent-title">
          <div className="team-account-heading">
            <p className="eyebrow">Agent</p>
            <h2 id="create-agent-title">Create an agent account</h2>
            <p>Agents can receive conversations and work in assigned Pages.</p>
          </div>
          <form className="team-account-form" onSubmit={handleCreateAgent}>
            {accountInput("agent-username", "Username", "agentUsername", "agent-username-hint")}
            {agentError && <p className="form-error" role="alert">{agentError}</p>}
            <Button disabled={pending !== null || isDemo} type="submit">
              {pending === "agent" ? "Creating agent…" : "Create agent"}
            </Button>
          </form>
        </Card>

        {isSuperAdmin && (
          <Card className="team-account-card" as="section" aria-labelledby="create-admin-title">
            <div className="team-account-heading">
              <p className="eyebrow">Super Admin</p>
              <h2 id="create-admin-title">Create an admin account</h2>
              <p>Admins can manage agents, routing, and workspace reports.</p>
            </div>
            <form className="team-account-form" onSubmit={handleCreateAdmin}>
              {accountInput("admin-username", "Username", "adminUsername", "admin-username-hint")}
              {adminError && <p className="form-error" role="alert">{adminError}</p>}
              <Button disabled={pending !== null || isDemo} type="submit">
                {pending === "admin" ? "Creating admin…" : "Create admin"}
              </Button>
            </form>
          </Card>
        )}
      </div>

      <AccountDirectory canManageAdmins={isSuperAdmin} />

      {createdAccount && (
        <TemporaryCredentialsDialog
          credentials={createdAccount.credentials}
          description="This temporary password appears only in this dialog. Copy and share it securely with the new account holder."
          dismissLabel="Done"
          eyebrow={`${createdAccount.accountType === "agent" ? "Agent" : "Admin"} account created`}
          onClose={closeCredentials}
          title="Save these sign-in details"
        />
      )}
    </div>
  );
}
