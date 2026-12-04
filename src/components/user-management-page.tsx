import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { ApiError, createAdmin, createAgent } from "../lib/api";
import { useDemoSession } from "../lib/session-context";
import { checkManagedUsername } from "../lib/user-management-api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { AccountEditorDialog } from "./account-editors";
import { AccountDirectory } from "./account-directory";
import type { TemporaryCredentials } from "./temporary-credentials-dialog";

const accountRoles = [
  { value: "agent", label: "Agent", description: "Receives and handles conversations." },
  { value: "admin", label: "Admin", description: "Manages agents, routing, and reports." },
] as const;

function validateUsername(username: string) {
  if (/\s/.test(username)) return "Spaces aren’t allowed.";
  if (username.length < 2) return "Enter at least 2 characters.";
  if (username.length > 64) return "Enter no more than 64 characters.";
  if (!/^[A-Za-z0-9._-]+$/.test(username)) return "Use only letters, numbers, dots, underscores, or hyphens.";
  return "";
}

export function UserManagementPage() {
  const { user, isDemo } = useDemoSession();
  const queryClient = useQueryClient();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const [pending, setPending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [role, setRole] = useState<"agent" | "admin">("agent");
  const [username, setUsername] = useState("");
  const [checkedName, setCheckedName] = useState("");
  const [error, setError] = useState("");
  const [discard, setDiscard] = useState(false);
  const [copied, setCopied] = useState<"password" | "details" | null>(null);
  const [credentials, setCredentials] = useState<TemporaryCredentials | null>(null);
  const copyButtonRef = useRef<HTMLButtonElement>(null);
  const continueButtonRef = useRef<HTMLButtonElement>(null);
  const validationError = validateUsername(username);

  useEffect(() => {
    if (!adding || credentials || validationError) return;
    const timer = window.setTimeout(() => setCheckedName(username), 300);
    return () => window.clearTimeout(timer);
  }, [adding, credentials, username, validationError]);

  useEffect(() => {
    if (discard) continueButtonRef.current?.focus();
    else if (credentials) copyButtonRef.current?.focus();
  }, [credentials, discard]);

  const checkingName = adding && !credentials && !isDemo && !validationError && checkedName === username;
  const availability = useQuery({
    queryKey: ["managed-username-availability", checkedName.toLowerCase()],
    queryFn: ({ signal }) => checkManagedUsername(checkedName, signal),
    enabled: checkingName,
    retry: false,
  });
  const nameAvailable = checkingName && availability.isSuccess && availability.data.available;
  const fieldError = (username ? validationError : "") ||
    (checkingName && availability.data?.available === false ? "This username is already in use." : "");

  function closeAccountDialog() {
    setAdding(false);
    setCredentials(null);
    setDiscard(false);
  }

  function requestClose() {
    if (pending) return;
    if (credentials ? !copied : Boolean(username)) setDiscard(true);
    else closeAccountDialog();
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!nameAvailable || isDemo || pending) return;
    const accountType = isSuperAdmin ? role : "agent";
    setError("");
    setPending(true);
    try {
      const result = await (accountType === "admin" ? createAdmin({ username }) : createAgent({ username }));
      void queryClient.invalidateQueries({ queryKey: [accountType === "admin" ? "admin-accounts" : "agents"] });
      queryClient.setQueryData(["managed-username-availability", username.toLowerCase()], { available: false });
      setCredentials(result.credentials);
    } catch (caught) {
      const conflict = caught instanceof ApiError && caught.status === 409;
      if (conflict) queryClient.setQueryData(["managed-username-availability", username.toLowerCase()], { available: false });
      else setError(caught instanceof ApiError ? caught.message : "The account could not be created. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function copyCredentials(kind: "password" | "details") {
    if (!credentials) return;
    const loginUrl = credentials.signInUrl ?? new URL("/login", window.location.origin).href;
    try {
      await navigator.clipboard.writeText(
        kind === "password" ? credentials.temporaryPassword : `Username: ${credentials.username}\nTemporary password: ${credentials.temporaryPassword}\nSign in: ${loginUrl}`,
      );
      setCopied(kind);
    } catch {
      toast.error("Could not copy login details. You can select and copy them here.");
    }
  }

  return (
    <div className="route-screen user-management-page">
      <header className="page-heading user-management-heading">
        <div>
          <h1>User management</h1>
          <p className="page-description">Manage profiles and account access.</p>
        </div>
        <Button disabled={isDemo} onClick={() => {
          setUsername("");
          setCheckedName("");
          setRole("agent");
          setError("");
          setCopied(null);
          setAdding(true);
        }}><UserPlus size={17} aria-hidden="true" /> Add account</Button>
      </header>
      {isDemo && <p className="demo-action-notice" role="status">Account changes are disabled in preview.</p>}
      <AccountDirectory canManageAdmins={isSuperAdmin} readOnly={isDemo} />

      {adding && (
        <AccountEditorDialog title={credentials ? "Save these sign-in details" : "Add account"}
          description={credentials
            ? "This temporary password is shown once. The account holder must change it at first sign-in."
            : "We’ll generate a temporary password. They’ll be asked to change it on first sign-in."}
          pending={pending} dismissible managed onCancel={requestClose}>
          {credentials ? (
            <div className="add-account-form">
              <dl className="credential-values">
                <div><dt>Username</dt><dd><code>{credentials.username}</code></dd></div>
                <div><dt>Temporary password</dt><dd><code>{credentials.temporaryPassword}</code></dd></div>
                <div><dt>Sign-in link</dt><dd>{credentials.signInUrl ?? new URL("/login", window.location.origin).href}</dd></div>
              </dl>
              <div className="add-account-actions">
                <Button variant="ghost" onClick={() => void copyCredentials("password")}>
                  {copied === "password" ? "Password copied" : "Copy password"}
                </Button>
                <Button variant="outline" ref={copyButtonRef} onClick={() => void copyCredentials("details")}>
                  {copied === "details" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                  {copied === "details" ? "Copied" : "Copy login details"}
                </Button>
                <Button onClick={requestClose}>Done</Button>
              </div>
            </div>
          ) : (
            <form className="add-account-form" onSubmit={createAccount} noValidate>
              <div className="form-field">
                <label htmlFor="new-account-username">Username</label>
                <Input id="new-account-username" value={username} disabled={pending} autoComplete="off"
                  placeholder="e.g. jane.santos" required aria-invalid={Boolean(fieldError)}
                  aria-describedby="new-account-username-help"
                  onChange={(event) => { setUsername(event.target.value); setError(""); }} />
                <div className="add-account-help" id="new-account-username-help" aria-live="polite">
                  {fieldError ? <span className="form-error">{fieldError}</span>
                    : nameAvailable ? <span className="add-account-valid"><Check size={14} aria-hidden="true" /> Username available</span>
                    : !validationError ? <span>{availability.isError && checkingName ? "Couldn’t check username availability." : "Checking availability…"}</span>
                    : <span>Use 2–64 letters, numbers, dots, underscores, or hyphens.</span>}
                  <span aria-hidden="true">{username.length}/64</span>
                </div>
                {checkingName && availability.isError && <Button type="button" variant="ghost" size="small"
                  onClick={() => void availability.refetch()}>Retry username check</Button>}
                {error && <p className="form-error" role="alert">{error}</p>}
              </div>
              {isSuperAdmin && <fieldset className="account-role-options" disabled={pending}>
                <legend>Role</legend>
                <div className="account-role-segments">
                  {accountRoles.map(({ value, label, description }) => (
                    <label key={value} className="account-role-option">
                      <input type="radio" name="role" checked={role === value} onChange={() => setRole(value)}
                        aria-label={label} aria-describedby={`account-role-${value}-description`} />
                      <span className="account-role-title">{label} {role === value && <Check size={15} aria-hidden="true" />}</span>
                      <span className="account-role-description" id={`account-role-${value}-description`}>{description}</span>
                    </label>
                  ))}
                </div>
              </fieldset>}
              <div className="add-account-actions">
                <Button type="button" variant="ghost" disabled={pending} onClick={requestClose}>Cancel</Button>
                <Button type="submit" disabled={!nameAvailable || pending}>{pending ? "Creating…" : "Create account"}</Button>
              </div>
            </form>
          )}
          {discard && (
            <div className="add-account-discard">
              <p role="alert">{credentials
                ? "You haven’t copied these credentials. Closing this dialog hides the password permanently."
                : "Close and discard the username you entered?"}</p>
              <div className="add-account-actions">
                <Button variant="outline" ref={continueButtonRef} onClick={() => setDiscard(false)}>Keep open</Button>
                <Button variant="ghost" onClick={closeAccountDialog}>Close anyway</Button>
              </div>
            </div>
          )}
        </AccountEditorDialog>
      )}
    </div>
  );
}
