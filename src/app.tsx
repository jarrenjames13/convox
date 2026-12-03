import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/app-shell";
import { AccountPage } from "./components/account-page";
import { FacebookPagesSettingsPage } from "./components/facebook-pages-settings";
import { InboxPreview } from "./components/inbox-preview";
import { TeamPage } from "./components/team-page";
import { UserManagementPage } from "./components/user-management-page";
import { PagePlaceholder } from "./components/page-placeholder";
import { PublicScreen } from "./components/public-screen";
import type { UserRole } from "./types/api";
import { useDemoSession } from "./lib/session-context";
import { PreviewWorkspace } from "./components/preview-workspace";
import { LandingPage } from "./components/landing-page";

const ADMIN_ROLES: UserRole[] = ["SUPER_ADMIN", "ADMIN"];
const DashboardReport = lazy(() =>
  import("./components/reports/dashboard-report").then((module) => ({
    default: module.DashboardReport,
  })),
);
const PageTelemetryReport = lazy(() =>
  import("./components/reports/page-telemetry-report").then((module) => ({
    default: module.PageTelemetryReport,
  })),
);
const AgentHandoffsReport = lazy(() =>
  import("./components/reports/agent-handoffs-report").then((module) => ({
    default: module.AgentHandoffsReport,
  })),
);
const AuditViewer = lazy(() =>
  import("./components/audit-viewer").then((module) => ({
    default: module.AuditViewer,
  })),
);
const PasswordRecoveryRequestScreen = lazy(() =>
  import("./components/password-recovery-request").then((module) => ({
    default: module.PasswordRecoveryRequestScreen,
  })),
);
const PasswordResetScreen = lazy(() =>
  import("./components/password-reset").then((module) => ({
    default: module.PasswordResetScreen,
  })),
);
const QuickRepliesSettingsPage = lazy(() =>
  import("./components/quick-replies-settings").then((module) => ({
    default: module.QuickRepliesSettingsPage,
  })),
);
const MobileReleasesPage = lazy(() =>
  import("./components/mobile-releases").then((module) => ({
    default: module.MobileReleasesPage,
  })),
);


function SessionGate() {
  const { user, needsOnboarding, isRestoringSession } = useDemoSession();
  if (isRestoringSession) return <SessionRestoringScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (needsOnboarding) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

function SessionRestoringScreen() {
  return (
    <main className="session-restoring-screen" role="status">
      Restoring your session…
    </main>
  );
}

function PreviewRoute() {
  const { user, isDemo, isRestoringSession, needsOnboarding, enterPreview } = useDemoSession();
  useEffect(() => {
    if (!isRestoringSession && !user) enterPreview();
  }, [enterPreview, isRestoringSession, user]);

  if (!isRestoringSession && user) {
    return <Navigate to={!isDemo && needsOnboarding ? "/onboarding" : "/inbox"} replace />;
  }
  return <SessionRestoringScreen />;
}

function LoginRoute() {
  const { user, isDemo, needsOnboarding, isRestoringSession } = useDemoSession();
  if (isRestoringSession) return <SessionRestoringScreen />;
  if (user && !isDemo) {
    return <Navigate to={needsOnboarding ? "/onboarding" : "/inbox"} replace />;
  }
  return <PublicScreen kind="login" />;
}

function OnboardingRoute() {
  const { user, isDemo, needsOnboarding, isRestoringSession } = useDemoSession();
  if (isRestoringSession) return <SessionRestoringScreen />;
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
  const { user, demoRoleControls } = useDemoSession();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) {
    if (demoRoleControls) return <Navigate to="/inbox" replace />;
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


function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/preview" element={<PreviewRoute />} />
      <Route path="/login" element={<LoginRoute />} />
      <Route
        path="/forgot-password"
        element={
          <Suspense fallback={<ReportRouteLoading />}>
            <PasswordRecoveryRequestScreen />
          </Suspense>
        }
      />
      <Route
        path="/reset-password"
        element={
          <Suspense fallback={<ReportRouteLoading />}>
            <PasswordResetScreen />
          </Suspense>
        }
      />
      <Route path="/seed" element={<PublicScreen kind="seed" />} />
      <Route path="/onboarding" element={<OnboardingRoute />} />
      <Route element={<SessionGate />}>
        <Route element={<AppShell />}>
          <Route element={<PreviewWorkspace />}>
            <Route path="inbox/:conversationId?" element={<InboxPreview />} />
            <Route
              path="mobile-app"
              element={
                <RoleGate>
                  <Suspense fallback={<ReportRouteLoading />}>
                    <MobileReleasesPage />
                  </Suspense>
                </RoleGate>
              }
            />
            <Route
              path="dashboard"
              element={
                <RoleGate roles={ADMIN_ROLES}>
                  <Suspense fallback={<ReportRouteLoading />}>
                    <DashboardReport />
                  </Suspense>
                </RoleGate>
              }
            />
            <Route
              path="reports/page-telemetry"
              element={
                <RoleGate roles={ADMIN_ROLES}>
                  <Suspense fallback={<ReportRouteLoading />}>
                    <PageTelemetryReport />
                  </Suspense>
                </RoleGate>
              }
            />
            <Route
              path="reports/agent-handoffs"
              element={
                <RoleGate roles={ADMIN_ROLES}>
                  <Suspense fallback={<ReportRouteLoading />}>
                    <AgentHandoffsReport />
                  </Suspense>
                </RoleGate>
              }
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
              path="users"
              element={
                <RoleGate roles={ADMIN_ROLES}>
                  <UserManagementPage />
                </RoleGate>
              }
            />
            <Route
              path="audit-log"
              element={
                <RoleGate roles={ADMIN_ROLES}>
                  <Suspense fallback={<ReportRouteLoading />}>
                    <AuditViewer />
                  </Suspense>
                </RoleGate>
              }
            />
            <Route
              path="settings/quick-replies"
              element={
                <Suspense fallback={<ReportRouteLoading />}>
                  <QuickRepliesSettingsPage />
                </Suspense>
              }
            />
            <Route
              path="settings/pages"
              element={
                <RoleGate roles={["SUPER_ADMIN"]}>
                  <FacebookPagesSettingsPage />
                </RoleGate>
              }
            />
            <Route
              path="settings/account"
              element={
                <RoleGate>
                  <AccountPage />
                </RoleGate>
              }
            />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function ReportRouteLoading() {
  return (
    <div className="route-screen" role="status">
      Loading report…
    </div>
  );
}

export function App() {
  return <AppRoutes />;
}
