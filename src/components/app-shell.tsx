import {
  Activity,
  ArrowLeftRight,
  Inbox,
  LayoutDashboard,
  Link2,
  Menu,
  Moon,
  PanelLeftClose,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { ROLE_LABELS } from "../lib/role-labels";
import { useDemoSession } from "../lib/session-context";
import type { UserRole } from "../types/api";
import { useUiPreferences } from "../lib/preferences";
import { Button } from "./ui/button";

type NavItem = {
  label: string;
  to: string;
  icon: LucideIcon;
  roles?: UserRole[];
};

type NavGroup = {
  label: string;
  items: NavItem[];
};

const ADMIN_ROLES: UserRole[] = ["SUPER_ADMIN", "ADMIN"];

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Workspace",
    items: [{ label: "My Inbox", to: "/inbox", icon: Inbox }],
  },
  {
    label: "Reports",
    items: [
      {
        label: "Dashboard",
        to: "/dashboard",
        icon: LayoutDashboard,
        roles: ADMIN_ROLES,
      },
      {
        label: "Page Telemetry",
        to: "/reports/page-telemetry",
        icon: Activity,
        roles: ADMIN_ROLES,
      },
      {
        label: "Agent Handoffs",
        to: "/reports/agent-handoffs",
        icon: ArrowLeftRight,
        roles: ADMIN_ROLES,
      },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "Team & Routing", to: "/team", icon: Users, roles: ADMIN_ROLES },
      {
        label: "Facebook Pages",
        to: "/settings/pages",
        icon: Settings,
        roles: ["SUPER_ADMIN"],
      },
      { label: "Account & Linking", to: "/settings/account", icon: Link2 },
    ],
  },
];

const ROLE_OPTIONS: UserRole[] = ["SUPER_ADMIN", "ADMIN", "AGENT"];

function ThemeToggle() {
  const theme = useUiPreferences((state) => state.theme);
  const toggleTheme = useUiPreferences((state) => state.toggleTheme);
  const Icon = theme === "light" ? Moon : Sun;
  const nextTheme = theme === "light" ? "dark" : "light";

  return (
    <Button
      aria-label="Toggle color theme"
      aria-pressed={theme === "dark"}
      className="theme-toggle"
      onClick={toggleTheme}
      size="icon"
      title={`Switch to ${nextTheme} theme`}
      variant="outline"
    >
      <Icon aria-hidden="true" size={18} />
      <span className="sr-only">Switch to {nextTheme} theme</span>
    </Button>
  );
}

function roleCanSee(item: NavItem, role: UserRole) {
  return !item.roles || item.roles.includes(role);
}

export function AppShell() {
  const { user, demoRoleControls, isDemo, setDemoRole } = useDemoSession();
  const sidebarCollapsed = useUiPreferences((state) => state.sidebarCollapsed);
  const toggleSidebar = useUiPreferences((state) => state.toggleSidebar);
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileViewport, setMobileViewport] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 760px)").matches,
  );
  const sidebarRef = useRef<HTMLElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 760px)");
    const updateViewport = () => {
      setMobileViewport(media.matches);
      if (!media.matches) setMobileOpen(false);
    };
    media.addEventListener("change", updateViewport);
    return () => media.removeEventListener("change", updateViewport);
  }, []);

  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter(
          (item) => user && roleCanSee(item, user.role),
        ),
      })).filter((group) => group.items.length > 0),
    [user],
  );

  const currentLabel =
    NAV_GROUPS.flatMap((group) => group.items).find(
      (item) =>
        location.pathname === item.to ||
        location.pathname.startsWith(`${item.to}/`),
    )?.label ??
    (location.pathname.startsWith("/inbox") ? "My Inbox" : "Convox");
  const displayName = user?.fullName?.trim() || user?.username || "Account";
  const avatarInitials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  useEffect(() => {
    if (!mobileOpen) return;

    const sidebar = sidebarRef.current;
    const menuTrigger = menuTriggerRef.current;
    const focusable = () =>
      Array.from(
        sidebar?.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled]), select:not([disabled])",
        ) ?? [],
      );
    focusable()[0]?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const elements = focusable();
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      menuTrigger?.focus();
    };
  }, [mobileOpen]);

  function closeMobileNavigation() {
    setMobileOpen(false);
  }

  return (
    <div
      className={`app-layout${sidebarCollapsed ? " sidebar-collapsed" : ""}`}
    >
      {mobileOpen && (
        <button
          aria-label="Close navigation menu"
          className="drawer-backdrop"
          onClick={closeMobileNavigation}
          type="button"
        />
      )}

      <aside
        aria-label="Primary navigation"
        aria-hidden={mobileViewport && !mobileOpen ? true : undefined}
        aria-modal={mobileOpen ? true : undefined}
        className={`sidebar${mobileOpen ? " is-mobile-open" : ""}`}
        id="primary-navigation"
        inert={mobileViewport && !mobileOpen}
        ref={sidebarRef}
        role={mobileOpen ? "dialog" : undefined}
      >
        <div className="sidebar-brand-row">
          <Link
            aria-label={
              sidebarCollapsed && !mobileViewport
                ? "Convox home and expand sidebar"
                : "Convox home"
            }
            className="brand"
            onClick={() => {
              closeMobileNavigation();
              if (sidebarCollapsed && !mobileViewport) toggleSidebar();
            }}
            title={sidebarCollapsed ? "Expand sidebar" : undefined}
            to="/inbox"
          >
            <span className="brand-mark" aria-hidden="true">
              C
            </span>
            <span className="brand-word">convox</span>
          </Link>
          {!sidebarCollapsed && (
            <Button
              aria-label="Collapse sidebar"
              className="sidebar-collapse-button desktop-only"
              onClick={toggleSidebar}
              size="icon"
              title="Collapse sidebar"
              variant="ghost"
            >
              <PanelLeftClose aria-hidden="true" size={18} />
            </Button>
          )}
          <Button
            aria-label="Close navigation menu"
            className="mobile-only drawer-close-button"
            onClick={closeMobileNavigation}
            size="icon"
            variant="ghost"
          >
            <X aria-hidden="true" size={18} />
          </Button>
        </div>

        <nav aria-label="Workspace destinations" className="sidebar-navigation">
          {visibleGroups.map((group) => (
            <section
              aria-label={group.label}
              className="nav-group"
              key={group.label}
            >
              <h2 className="nav-group-label">{group.label}</h2>
              <ul>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        aria-label={item.label}
                        className={({ isActive }) =>
                          `nav-link${isActive ? " is-active" : ""}`
                        }
                        onClick={closeMobileNavigation}
                        title={sidebarCollapsed ? item.label : undefined}
                        to={item.to}
                      >
                        <Icon aria-hidden="true" size={18} strokeWidth={1.9} />
                        <span className="nav-link-label">{item.label}</span>
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="connection-status">
            <span className="connection-dot" aria-hidden="true" />
            <span className="nav-link-label">
              {isDemo ? "Demo preview · no live data" : "Authenticated session"}
            </span>
          </div>
          <Link
            aria-label="Open account and linking settings"
            className="sidebar-profile"
            onClick={closeMobileNavigation}
            title={sidebarCollapsed ? `${displayName} · ${user ? ROLE_LABELS[user.role] : ""}` : undefined}
            to="/settings/account"
          >
            <span className="avatar" aria-hidden="true">
              {avatarInitials || "U"}
            </span>
            <span className="profile-copy nav-link-label">
              <strong>{displayName}</strong>
              <small>{user ? ROLE_LABELS[user.role] : "Account"}</small>
            </span>
            <ShieldCheck
              aria-hidden="true"
              className="profile-role-icon"
              size={16}
            />
          </Link>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <Button
              aria-controls="primary-navigation"
              aria-expanded={mobileOpen}
              aria-label={
                mobileOpen ? "Close navigation menu" : "Open navigation menu"
              }
              className="mobile-only mobile-menu-button"
              onClick={() => setMobileOpen(true)}
              ref={menuTriggerRef}
              size="icon"
              variant="ghost"
            >
              <Menu aria-hidden="true" size={20} />
            </Button>
            <div
              aria-label={`Current page: ${currentLabel}`}
              className="breadcrumbs"
            >
              <span className="breadcrumb-root">Workspace</span>
              <span aria-hidden="true" className="breadcrumb-divider">
                /
              </span>
              <span className="breadcrumb-current">{currentLabel}</span>
            </div>
          </div>

          <div className="topbar-actions">
            {demoRoleControls && user && (
              <label className="demo-role-control">
                <span>Preview role</span>
                <select
                  aria-label="Preview the app as a role"
                  onChange={(event) =>
                    setDemoRole(event.target.value as UserRole)
                  }
                  value={user.role}
                >
                  {ROLE_OPTIONS.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <ThemeToggle />
            <Link
              aria-label="Open account and linking settings"
              className="topbar-account"
              to="/settings/account"
            >
              <span className="avatar avatar--small" aria-hidden="true">
                {avatarInitials || "U"}
              </span>
              <span className="topbar-account-name">
                {displayName}
              </span>
            </Link>
          </div>
        </header>
        <main className="main-content" id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
