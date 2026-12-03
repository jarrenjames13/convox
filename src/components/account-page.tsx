import { Facebook, KeyRound, Pencil } from "lucide-react";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getFacebookLinkStatus, unlinkFacebook } from "../lib/api";
import { useFacebookAuthFlow } from "../lib/facebook-auth";
import { useSession } from "../lib/session-context";
import { PasswordEditor, ProfileEditor } from "./account-editors";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

export function AccountPage() {
  const queryClient = useQueryClient();
  const { user, isDemo, demoRoleControls } = useSession();
  const facebook = useFacebookAuthFlow();
  const [editor, setEditor] = useState<"profile" | "password" | null>(null);
  const [accountNotice, setAccountNotice] = useState("");
  const [unlinking, setUnlinking] = useState(false);
  const [unlinkError, setUnlinkError] = useState("");
  const [unlinkNotice, setUnlinkNotice] = useState("");
  const linkStatus = useQuery({
    queryKey: ["facebook-link-status"],
    queryFn: getFacebookLinkStatus,
    enabled: Boolean(user) && !isDemo,
    refetchOnWindowFocus: true,
  });

  async function handleUnlink() {
    setUnlinkError("");
    setUnlinkNotice("");
    setUnlinking(true);
    try {
      await unlinkFacebook();
      queryClient.setQueryData(["facebook-link-status"], { linked: false });
      setUnlinkNotice("Facebook sign-in has been disconnected from this Convox account.");
    } catch {
      setUnlinkError("Facebook sign-in could not be disconnected. Try again.");
    } finally {
      setUnlinking(false);
    }
  }

  function openEditor(next: "profile" | "password") {
    setAccountNotice("");
    setEditor(next);
  }

  function finishEditing(notice: string) {
    setEditor(null);
    setAccountNotice(notice);
  }

  const displayName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
    user?.fullName?.trim() ||
    user?.username ||
    "Account";

  return (
    <div className="route-screen">
      <header className="page-heading">
        <p className="eyebrow">My account</p>
        <h1>Account &amp; Linking</h1>
        <p className="page-description">
          Manage your Convox profile and the Facebook identity you use to sign in.
        </p>
      </header>

      {demoRoleControls && <p className="demo-action-notice">Sample account settings are read-only.</p>}
      <div className="account-settings-grid">
        <Card className="account-settings-card" as="section" aria-labelledby="account-profile-title">
          <p className="eyebrow">Convox account</p>
          <h2 id="account-profile-title">{displayName}</h2>
          <dl className="account-details">
            <div><dt>First name</dt><dd>{user?.firstName || "Not set"}</dd></div>
            <div><dt>Last name</dt><dd>{user?.lastName || "Not set"}</dd></div>
            <div><dt>Preferred name</dt><dd>{user?.preferredName || "Not set"}</dd></div>
            <div><dt>Email</dt><dd>{user?.email || "Not set"}</dd></div>
            <div><dt>Username</dt><dd>{user?.username}</dd></div>
            <div><dt>Role</dt><dd>{user?.role.replaceAll("_", " ")}</dd></div>
          </dl>
          <div className="account-editor-actions">
            <Button onClick={() => openEditor("profile")} disabled={!user || demoRoleControls} variant="outline">
              <Pencil aria-hidden="true" size={16} /> Edit profile
            </Button>
            <Button onClick={() => openEditor("password")} disabled={demoRoleControls} variant="outline">
              <KeyRound aria-hidden="true" size={16} /> Change password
            </Button>
          </div>
          {accountNotice && <p className="form-notice" role="status">{accountNotice}</p>}
        </Card>

        <Card className="account-settings-card" as="section" aria-labelledby="facebook-link-title">
          <p className="eyebrow">Sign-in option</p>
          <h2 id="facebook-link-title">Facebook sign-in</h2>
          <p className="account-settings-description">
            Link your own Facebook identity to this Convox account. Your Facebook password is never shared with Convox.
          </p>

          {isDemo ? (
            <p className="account-status-note" role="status">
              Sign in with your Convox account to view or change its Facebook link.
            </p>
          ) : linkStatus.isPending ? (
            <p className="account-status-note" role="status">Checking Facebook link status…</p>
          ) : linkStatus.isError ? (
            <p className="form-error" role="alert">Facebook link status is unavailable. Retry the page to check again.</p>
          ) : linkStatus.data?.linked ? (
            <div className="account-link-state">
              <p className="account-status-note" role="status">A Facebook identity is linked to this account.</p>
              {unlinkError && <p className="form-error" role="alert">{unlinkError}</p>}
              {unlinkNotice && <p className="form-notice" role="status">{unlinkNotice}</p>}
              <Button
                disabled={unlinking || facebook.pendingIntent !== null}
                onClick={() => void handleUnlink()}
                type="button"
                variant="outline"
              >
                {unlinking ? "Disconnecting…" : "Unlink Facebook"}
              </Button>
            </div>
          ) : (
            <div className="account-link-state">
              <p className="account-status-note" role="status">No Facebook identity is linked.</p>
              {unlinkError && <p className="form-error" role="alert">{unlinkError}</p>}
              {unlinkNotice && <p className="form-notice" role="status">{unlinkNotice}</p>}
              {facebook.error && <p className="form-error" role="alert">{facebook.error}</p>}
              {facebook.notice && <p className="form-notice" role="status">{facebook.notice}</p>}
              <Button
                disabled={facebook.pendingIntent !== null}
                onClick={() => void facebook.startLink()}
                type="button"
                variant="outline"
              >
                <Facebook aria-hidden="true" size={16} />
                {facebook.pendingIntent === "link" ? "Connecting to Facebook…" : "Link Facebook account"}
              </Button>
            </div>
          )}
        </Card>
      </div>
      {editor === "profile" && user && (
        <ProfileEditor user={user} onCancel={() => setEditor(null)} onSaved={finishEditing} />
      )}
      {editor === "password" && (
        <PasswordEditor onCancel={() => setEditor(null)} onSaved={finishEditing} />
      )}
    </div>
  );
}
