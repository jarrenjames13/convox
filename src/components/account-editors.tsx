import { X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, changeOwnPassword, updateOwnProfile } from "../lib/api";
import { useSession, type SessionUser } from "../lib/session-context";
import { Button } from "./ui/button";
import { ScrollArea } from "./ui/scroll-area";
import { Input } from "./ui/input";

type SaveState = { pending?: boolean; error?: string };

type EditorActions = {
  onCancel: () => void;
  onSaved: (notice: string) => void;
};

export function AccountEditorDialog({ title, description, pending, dismissible, managed, danger, onCancel, children }: {
  title: string;
  description: string;
  pending?: boolean;
  dismissible?: boolean;
  managed?: boolean;
  danger?: boolean;
  onCancel: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog?.showModal();
    dialog?.querySelector("input")?.focus();
    return () => {
      dialog?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return (
    <dialog
      aria-labelledby="account-editor-title"
      aria-describedby="account-editor-description"
      className={`account-editor-dialog${managed ? " account-management-dialog" : ""}${danger ? " account-management-dialog--danger" : ""}`}
      role={danger ? "alertdialog" : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
      onClick={(event) => {
        if (!dismissible || pending || event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX >= bounds.right ||
            event.clientY < bounds.top || event.clientY >= bounds.bottom) onCancel();
      }}
      ref={ref}
    >
      <ScrollArea className="account-editor-scroll">
        <div className="account-editor-content">
          <header className="account-editor-heading">
            {dismissible && <Button className="account-editor-close" variant="ghost" size="icon"
              type="button" aria-label="Close dialog" disabled={pending} onClick={onCancel}><X size={18} aria-hidden="true" /></Button>}
            <h2 id="account-editor-title">{title}</h2>
            <p className="account-settings-description" id="account-editor-description">{description}</p>
          </header>
          {children}
        </div>
      </ScrollArea>
    </dialog>
  );
}

export function ProfileEditor({ user, onCancel, onSaved }: { user: SessionUser } & EditorActions) {
  const { demoRoleControls, updateSessionUser } = useSession();
  const [email, setEmail] = useState(user.email ?? "");
  const emailChanged = email.trim().toLowerCase() !== (user.email ?? "").toLowerCase();
  const [save, setSave] = useState<SaveState>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (demoRoleControls || save.pending) return;
    const fields = new FormData(event.currentTarget);
    setSave({ pending: true });
    try {
      const { user: updated } = await updateOwnProfile({
        firstName: String(fields.get("firstName") ?? "").trim(),
        lastName: String(fields.get("lastName") ?? "").trim(),
        preferredName: String(fields.get("preferredName") ?? "").trim(),
        email: email.trim(),
        ...(emailChanged ? { currentPassword: String(fields.get("currentPassword") ?? "") } : {}),
      });
      updateSessionUser(updated);
      onSaved("Profile saved.");
    } catch (error) {
      setSave({ error: error instanceof ApiError ? error.message : "Could not save your profile. Try again." });
    }
  }

  return (
    <AccountEditorDialog
      title="Edit profile"
      description="Update the name and email on your Convox account."
      pending={save.pending}
      onCancel={onCancel}
    >
      <form className="account-editor" onSubmit={submit}>
        <fieldset className="account-editor-fields" disabled={demoRoleControls || save.pending}>
          <legend className="sr-only">Profile details</legend>
          <div className="account-editor-name">
            <label className="form-field">First name<Input name="firstName" autoComplete="given-name" defaultValue={user.firstName ?? ""} maxLength={160} required /></label>
            <label className="form-field">Last name<Input name="lastName" autoComplete="family-name" defaultValue={user.lastName ?? ""} maxLength={160} /></label>
          </div>
          <label className="form-field">Preferred name (optional)<Input name="preferredName" autoComplete="nickname" defaultValue={user.preferredName ?? ""} maxLength={160} /></label>
          <label className="form-field">Email<Input name="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={320} required /></label>
          {emailChanged && (
            <label className="form-field">
              Current password for email change
              <Input name="currentPassword" type="password" autoComplete="current-password" maxLength={128} required />
            </label>
          )}
          <div className="account-editor-actions">
            <Button type="button" onClick={onCancel} variant="outline">Cancel</Button>
            <Button type="submit">{save.pending ? "Saving…" : "Save profile"}</Button>
          </div>
        </fieldset>
        {save.error && <p className="form-error" role="alert">{save.error}</p>}
      </form>
    </AccountEditorDialog>
  );
}

export function PasswordEditor({ onCancel, onSaved }: EditorActions) {
  const { demoRoleControls, startSession } = useSession();
  const [change, setChange] = useState<SaveState>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (demoRoleControls || change.pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const currentPassword = String(fields.get("currentPassword") ?? "");
    const newPassword = String(fields.get("newPassword") ?? "");
    const confirmPassword = String(fields.get("confirmPassword") ?? "");
    if (newPassword !== confirmPassword) {
      setChange({ error: "New password confirmation does not match." });
      return;
    }
    setChange({ pending: true });
    try {
      const session = await changeOwnPassword({ currentPassword, newPassword, confirmPassword });
      startSession(session);
      onSaved("Password changed.");
    } catch (error) {
      setChange({ error: error instanceof ApiError ? error.message : "Could not change your password. Try again." });
    }
  }

  return (
    <AccountEditorDialog
      title="Change password"
      description="Use at least 10 characters with uppercase and lowercase letters, a number, and a special character. This signs you out on other devices."
      pending={change.pending}
      onCancel={onCancel}
    >
      <form className="account-editor" onSubmit={submit}>
        <fieldset className="account-editor-fields" disabled={demoRoleControls || change.pending}>
          <legend className="sr-only">Password fields</legend>
          <label className="form-field">Current password<Input name="currentPassword" type="password" autoComplete="current-password" maxLength={128} required /></label>
          <label className="form-field">New password<Input name="newPassword" type="password" autoComplete="new-password" aria-describedby="account-editor-description" minLength={10} maxLength={128} required /></label>
          <label className="form-field">Confirm new password<Input name="confirmPassword" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label>
          <div className="account-editor-actions">
            <Button type="button" onClick={onCancel} variant="outline">Cancel</Button>
            <Button type="submit">{change.pending ? "Changing…" : "Change password"}</Button>
          </div>
        </fieldset>
        {change.error && <p className="form-error" role="alert">{change.error}</p>}
      </form>
    </AccountEditorDialog>
  );
}
