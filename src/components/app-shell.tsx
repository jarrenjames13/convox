import { RoutingAvailability } from "./routing-availability";
import { ScrollArea } from "./ui/scroll-area";
import { Select, SelectItem } from "./ui/select";
import {
  Activity,
  ArrowLeftRight,
  ClipboardList,
  Inbox,
  LayoutDashboard,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Smartphone,
  Sun,
  Users,
  UserCog,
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
import { SidebarAccountMenu } from "./sidebar-account-menu";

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
    items: [
      { label: "My Inbox", to: "/inbox", icon: Inbox },
      { label: "Quick replies", to: "/settings/quick-replies", icon: ClipboardList },
      { label: "Mobile app", to: "/mobile-app", icon: Smartphone },
    ],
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
      {
        label: "Audit log",
        to: "/audit-log",
        icon: ClipboardList,
        roles: ADMIN_ROLES,
      },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "User management", to: "/users", icon: UserCog, roles: ADMIN_ROLES },
      { label: "Team & Routing", to: "/team", icon: Users, roles: ADMIN_ROLES },
      {
        label: "Facebook Pages",
        to: "/settings/pages",
        icon: Settings,
        roles: ["SUPER_ADMIN"],
      },
    ],
  },
];

const ROLE_OPTIONS: UserRole[] = ["SUPER_ADMIN", "ADMIN", "AGENT"];

const SIDEBAR_SHORTCUT_LABEL =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)
    ? "⌘+Shift+S"
    : "Ctrl+Shift+S";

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
  const { user, demoRoleControls, isDemo, setDemoRole, exitPreview } = useDemoSession();
  const sidebarCollapsed = useUiPreferences((state) => state.sidebarCollapsed);
  const toggleSidebar = useUiPreferences((state) => state.toggleSidebar);
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileViewport, setMobileViewport] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1024px)").matches,
  );
  const sidebarRef = useRef<HTMLElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function handleSidebarShortcut(event: KeyboardEvent) {
      const target = event.target;
      const isEditableTarget =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

      if (
        mobileViewport ||
        isEditableTarget ||
        !event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.code !== "KeyS"
      ) {
        return;
      }

      event.preventDefault();
      toggleSidebar();
    }

    document.addEventListener("keydown", handleSidebarShortcut);
    return () => document.removeEventListener("keydown", handleSidebarShortcut);
  }, [mobileViewport, toggleSidebar]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1024px)");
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
  const isInboxRoute =
    location.pathname === "/inbox" || location.pathname.startsWith("/inbox/");

  useEffect(() => {
    if (!mobileOpen) return;

    const sidebar = sidebarRef.current;
    const menuTrigger = menuTriggerRef.current;
    const focusable = () =>
      Array.from(
        sidebar?.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled]), select:not([disabled])",
        ) ?? [],
      ).filter((element) => !element.closest("[hidden]"));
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

  const brandExpandsSidebar = sidebarCollapsed && !mobileViewport;

  return (
    <div
      className={`app-layout${sidebarCollapsed ? " sidebar-collapsed" : ""}${isInboxRoute ? " app-layout--inbox" : ""}${isDemo ? " app-layout--preview" : ""}`}
    >
      {isDemo && (
        <section aria-label="Preview mode" className="preview-banner">
          <p><strong>Demo</strong><span>Sample data</span></p>
          <div className="preview-banner-actions">
            <Link className="button button--outline button--small" to="/">Exit preview</Link>
            <Link className="button button--default button--small" onClick={exitPreview} to="/login">Sign in</Link>
          </div>
        </section>
      )}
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
              brandExpandsSidebar
                ? isDemo ? "Expand sidebar" : "Convox home and expand sidebar"
                : "Convox home"
            }
            className="brand"
            onClick={(event) => {
              closeMobileNavigation();
              if (brandExpandsSidebar) {
                if (isDemo) event.preventDefault();
                toggleSidebar();
              }
            }}
            to={isDemo ? (brandExpandsSidebar ? location : "/") : "/inbox"}
          >
            <span className="brand-mark" aria-hidden="true">
              <span className="brand-mark-image" />
              <span className="brand-hover-icon">
                <PanelLeftOpen size={17} strokeWidth={1.9} />
              </span>
            </span>
            <span className="brand-word">convo<span className="brand-accent">x</span></span>
            {brandExpandsSidebar && (
              <span aria-hidden="true" className="sidebar-control-tooltip">
                Expand sidebar
                <kbd>{SIDEBAR_SHORTCUT_LABEL}</kbd>
              </span>
            )}
          </Link>
          {!sidebarCollapsed && (
            <Button
              aria-label="Collapse sidebar"
              className="sidebar-collapse-button desktop-only"
              onClick={toggleSidebar}
              size="icon"
              variant="ghost"
            >
              <PanelLeftClose aria-hidden="true" size={18} />
              <span aria-hidden="true" className="sidebar-control-tooltip">
                Collapse sidebar
                <kbd>{SIDEBAR_SHORTCUT_LABEL}</kbd>
              </span>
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

        <ScrollArea className="sidebar-navigation">
          <nav aria-label="Workspace destinations">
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
        </ScrollArea>

        <div className="sidebar-footer">
          {!isDemo && (
            <div className="connection-status">
              <span className="connection-dot" aria-hidden="true" />
              <span className="nav-link-label">Authenticated session</span>
            </div>
          )}
          <SidebarAccountMenu onCloseMobileNavigation={closeMobileNavigation} />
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
                <Select
                  aria-label="Preview the app as a role"
                  onValueChange={(value) =>
                    setDemoRole(value as UserRole)
                  }
                  value={user.role}
                >
                  {ROLE_OPTIONS.map((role) => (
                    <SelectItem key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </SelectItem>
                  ))}
                </Select>
              </label>
            )}
            {user?.role === "AGENT" && <RoutingAvailability key={user.id} />}
            <ThemeToggle />
          </div>
        </header>
        <main
          className={`main-content${isInboxRoute ? " main-content--inbox" : ""}`}
          id="main-content"
          tabIndex={-1}
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
