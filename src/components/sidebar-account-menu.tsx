import { ScrollArea } from "./ui/scroll-area";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ExternalLink, Facebook, LogOut, Unlink, UserRound } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { getFacebookLinkStatus, unlinkFacebook } from "../lib/api";
import { useFacebookAuthFlow } from "../lib/facebook-auth";
import { ROLE_LABELS } from "../lib/role-labels";
import { useSession } from "../lib/session-context";
import { Button } from "./ui/button";

export function SidebarAccountMenu({
  onCloseMobileNavigation,
}: {
  onCloseMobileNavigation: () => void;
}) {
  const { user, isDemo, signOut } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const facebook = useFacebookAuthFlow();
  const controlRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [unlinkError, setUnlinkError] = useState("");
  const [unlinkNotice, setUnlinkNotice] = useState("");
  const linkStatus = useQuery({
    queryKey: isDemo ? ["facebook-link-status", "preview"] : ["facebook-link-status"],
    queryFn: getFacebookLinkStatus,
    enabled: Boolean(user) && open,
    refetchOnWindowFocus: true,
  });

  useEffect(() => setOpen(false), [location.pathname]);

  const displayName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
    user?.fullName?.trim() ||
    user?.username ||
    "Account";
  const avatarInitials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !controlRef.current?.contains(target)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleUnlink() {
    setUnlinkError("");
    setUnlinkNotice("");
    setUnlinking(true);
    try {
      await unlinkFacebook();
      queryClient.setQueryData(["facebook-link-status"], { linked: false });
      setUnlinkNotice("Facebook sign-in is disconnected from this account.");
    } catch {
      setUnlinkError("Facebook sign-in could not be disconnected. Try again.");
    } finally {
      setUnlinking(false);
    }
  }

  async function handleSignOut() {
    setOpen(false);
    onCloseMobileNavigation();
    try {
      await signOut();
    } catch {
      // Local credentials are cleared even if the server cannot be reached.
    }
    navigate("/login", { replace: true });
  }

  function closeForNavigation() {
    setOpen(false);
    onCloseMobileNavigation();
  }

  return (
    <div className="sidebar-account-control" ref={controlRef}>
      <button
        aria-controls="sidebar-account-popover"
        aria-expanded={open}
        aria-label={`${open ? "Close" : "Open"} account menu for ${displayName}`}
        className="sidebar-profile"
        onClick={() => setOpen((current) => !current)}
        ref={triggerRef}
        title={`${displayName} · ${user ? ROLE_LABELS[user.role] : "Account"}`}
        type="button"
      >
        <span className="avatar" aria-hidden="true">{avatarInitials || "U"}</span>
        <span className="profile-copy nav-link-label">
          <strong>{displayName}</strong>
          <small>{user ? ROLE_LABELS[user.role] : "Account"}</small>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`sidebar-account-chevron${open ? " is-open" : ""}`}
          size={16}
        />
      </button>

      <ScrollArea
        viewportProps={{ role: "region", "aria-label": "Account and Facebook linking" }}
        className="sidebar-account-popover"
        hidden={!open}
        id="sidebar-account-popover"
        style={{ position: "absolute" }}
      >
          <div className="sidebar-account-heading">
            <span className="sidebar-account-heading-icon" aria-hidden="true">
              <UserRound size={17} />
            </span>
            <div>
              <strong>{displayName}</strong>
              <small>{user ? ROLE_LABELS[user.role] : "Account"}</small>
            </div>
          </div>

          <div className="sidebar-facebook-link">
            <p className="sidebar-popover-label">Facebook sign-in</p>
            {linkStatus.isPending ? (
              <p className="account-status-note" role="status">Checking link status…</p>
            ) : linkStatus.isError ? (
              <div className="sidebar-link-status-error">
                <p className="form-error" role="alert">Link status is unavailable.</p>
                <Button
                  onClick={() => void linkStatus.refetch()}
                  size="small"
                  variant="outline"
                >
                  Retry
                </Button>
              </div>
            ) : linkStatus.data?.linked ? (
              <div className="sidebar-link-status-row">
                <p className="account-status-note" role="status">Facebook is linked.</p>
                <Button
                  disabled={unlinking || facebook.pendingIntent !== null}
                  onClick={() => void handleUnlink()}
                  size="small"
                  variant="outline"
                >
                  <Unlink aria-hidden="true" size={14} />
                  {unlinking ? "Unlinking…" : "Unlink"}
                </Button>
              </div>
            ) : (
              <Button
                className="sidebar-facebook-action"
                disabled={facebook.pendingIntent !== null}
                onClick={() => {
                  setUnlinkError("");
                  setUnlinkNotice("");
                  facebook.clearMessages();
                  void facebook.startLink();
                }}
                size="small"
                variant="outline"
              >
                <Facebook aria-hidden="true" size={16} />
                {facebook.pendingIntent === "link" ? "Connecting…" : "Link Facebook"}
              </Button>
            )}
            {unlinkError && <p className="form-error" role="alert">{unlinkError}</p>}
            {facebook.error && <p className="form-error" role="alert">{facebook.error}</p>}
            {unlinkNotice && <p className="form-notice" role="status">{unlinkNotice}</p>}
            {facebook.notice && <p className="form-notice" role="status">{facebook.notice}</p>}
          </div>

          <div className="sidebar-account-actions">
            <Link
              className="sidebar-account-link"
              onClick={closeForNavigation}
              to="/settings/account"
            >
              <ExternalLink aria-hidden="true" size={15} />
              Account & Linking settings
            </Link>
            {isDemo ? (
              <Link className="sidebar-account-link" onClick={closeForNavigation} to="/">
                <LogOut aria-hidden="true" size={15} />
                Exit preview
              </Link>
            ) : (
              <Button
                className="sidebar-signout-button"
                disabled={facebook.pendingIntent !== null}
                onClick={() => void handleSignOut()}
                variant="ghost"
              >
                <LogOut aria-hidden="true" size={15} />
                Sign out
              </Button>
            )}
          </div>
      </ScrollArea>
    </div>
  );
}
