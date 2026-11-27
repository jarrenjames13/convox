import type { ReactNode } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/app-shell";
import { InboxPreview } from "./components/inbox-preview";
import { TeamPage } from "./components/team-page";
import {
  PagePlaceholder,
  type PlaceholderFeature,
} from "./components/page-placeholder";
import { PublicScreen } from "./components/public-screen";
import type { UserRole } from "./types/api";
import { useDemoSession } from "./lib/session-context";

const ADMIN_ROLES: UserRole[] = ["SUPER_ADMIN", "ADMIN"];

const PAGE_CONTENT: Record<
  string,
  {
    eyebrow: string;
    title: string;
    description: string;
    features: PlaceholderFeature[];
    roles?: UserRole[];
  }
> = {
  dashboard: {
    eyebrow: "Overview",
    title: "Dashboard",
    description:
      "A shared view of Messenger activity, response times, and current queue health.",
    roles: ADMIN_ROLES,
    features: [
      {
        title: "Cross-Page activity",
        description: "Period totals and reply source breakdowns.",
      },
      {
        title: "Live needs-reply queue",
        description: "Pending counts stay independent of report date filters.",
      },
      {
        title: "Agent workload",
        description: "Current assignments and selected-period reply figures.",
      },
    ],
  },
  telemetry: {
    eyebrow: "Reports",
    title: "Page Telemetry",
    description:
      "Page-level activity, response measures, unanswered work, and connection health.",
    roles: ADMIN_ROLES,
    features: [
      {
        title: "Page and date filters",
        description:
          "Include the reporting time zone and business-day boundary.",
      },
      {
        title: "Response measures",
        description:
          "Show first response, typical wait, and reply-time ranges.",
      },
      {
        title: "Page health",
        description: "Track sync progress and the last successful import.",
      },
    ],
  },
  handoffs: {
    eyebrow: "Reports",
    title: "Agent Handoffs",
    description:
      "Review automatic timeout handoffs by original agent and actual transfer date.",
    roles: ADMIN_ROLES,
    features: [
      {
        title: "Timeout transfers",
        description:
          "Keep automatic reply-timeout events separate from manual transfers.",
      },
      {
        title: "Wait details",
        description:
          "See the wait start, deadline, transfer time, and saved threshold.",
      },
      {
        title: "Overdue work",
        description:
          "Show conversations still waiting for an eligible replacement separately.",
      },
    ],
  },
  pages: {
    eyebrow: "Super Admin settings",
    title: "Facebook Pages",
    description:
      "Configure Page connections, history cutoffs, and import health.",
    roles: ["SUPER_ADMIN"],
    features: [
      {
        title: "Server-side credentials",
        description:
          "Page tokens remain in the backend and never appear in browser responses.",
      },
      {
        title: "Import start date",
        description: "Review the effective date and time zone before saving.",
      },
      {
        title: "Connection health",
        description: "Monitor status and the most recent successful sync.",
      },
    ],
  },
  account: {
    eyebrow: "My account",
    title: "Account & Linking",
    description:
      "Update profile details and link a Facebook identity for sign-in.",
    features: [
      {
        title: "Profile and password",
        description:
          "Complete required onboarding and keep credentials private.",
      },
      {
        title: "Facebook sign-in",
        description:
          "Link or unlink a Facebook identity after confirming ownership.",
      },
      {
        title: "Session controls",
        description:
          "Review sign-in state and securely end the current session.",
      },
    ],
  },
};

function SessionGate() {
  const { user, needsOnboarding } = useDemoSession();
  if (!user) return <Navigate to="/login" replace />;
  if (needsOnboarding) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

function LoginRoute() {
  const { user, isDemo, needsOnboarding } = useDemoSession();
  if (user && !isDemo) {
    return <Navigate to={needsOnboarding ? "/onboarding" : "/inbox"} replace />;
  }
  return <PublicScreen kind="login" />;
}

function OnboardingRoute() {
  const { user, isDemo, needsOnboarding } = useDemoSession();
  if (!user) return <Navigate to="/login" replace />;
  if (isDemo || !needsOnboarding) return <Navigate to="/inbox" replace />;
  return <PublicScreen kind="onboarding" />;
}

function RoleGate({
  roles,
  children,
}: {
  roles?: UserRole[];
  children: ReactNode;
}) {
  const { user } = useDemoSession();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) {
    return (
      <PagePlaceholder
        description="This destination is limited to the roles listed in the workspace plan."
        eyebrow="Access restricted"
        features={[]}
        title="You do not have access to this screen"
      />
    );
  }
  return children;
}

function ContentPage({ pageKey }: { pageKey: keyof typeof PAGE_CONTENT }) {
  const page = PAGE_CONTENT[pageKey];
  return (
    <RoleGate roles={page.roles}>
      <PagePlaceholder {...page} />
    </RoleGate>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route path="/seed" element={<PublicScreen kind="seed" />} />
      <Route path="/onboarding" element={<OnboardingRoute />} />
      <Route element={<SessionGate />}>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/inbox" replace />} />
          <Route path="inbox/:conversationId?" element={<InboxPreview />} />
          <Route
            path="dashboard"
            element={<ContentPage pageKey="dashboard" />}
          />
          <Route
            path="reports/page-telemetry"
            element={<ContentPage pageKey="telemetry" />}
          />
          <Route
            path="reports/agent-handoffs"
            element={<ContentPage pageKey="handoffs" />}
          />
          <Route
            path="team"
            element={
              <RoleGate roles={ADMIN_ROLES}>
                <TeamPage />
              </RoleGate>
            }
          />
          <Route
            path="settings/pages"
            element={<ContentPage pageKey="pages" />}
          />
          <Route
            path="settings/account"
            element={<ContentPage pageKey="account" />}
          />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  return <AppRoutes />;
}
