import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { UserRole } from "../types/api";
import type { AuthIdentityResponseDto, AuthTokenResponseDto } from "../types/api";
import { clearAccessToken, revokeRefreshToken, setAccessToken } from "./api";
import { DemoSessionContext } from "./session-context";
import type { DemoSessionContextValue, DemoUser } from "./session-context";

const DEMO_USERS: Record<UserRole, AuthIdentityResponseDto> = {
  SUPER_ADMIN: {
    id: "demo-super-admin",
    username: "demo.superadmin",
    email: "alex@example.invalid",
    firstName: "Alex",
    lastName: "Morgan",
    fullName: "Alex Morgan",
    preferredName: "Alex",
    role: "SUPER_ADMIN",
    isActive: true,
    mustChangePassword: false,
  },
  ADMIN: {
    id: "demo-admin",
    username: "demo.admin",
    email: "jamie@example.invalid",
    firstName: "Jamie",
    lastName: "Rivera",
    fullName: "Jamie Rivera",
    preferredName: null,
    role: "ADMIN",
    isActive: true,
    mustChangePassword: false,
  },
  AGENT: {
    id: "demo-agent",
    username: "demo.agent",
    email: "taylor@example.invalid",
    firstName: "Taylor",
    lastName: "Kim",
    fullName: "Taylor Kim",
    preferredName: null,
    role: "AGENT",
    isActive: true,
    mustChangePassword: false,
  },
};

export function DemoSessionProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<UserRole | null>(() =>
    import.meta.env.DEV ? "SUPER_ADMIN" : null,
  );
  const [authSession, setAuthSession] = useState<AuthTokenResponseDto | null>(null);

  const startSession = useCallback((session: AuthTokenResponseDto) => {
    setAccessToken(session.accessToken);
    setAuthSession(session);
  }, []);

  const clearSession = useCallback(() => {
    clearAccessToken();
    setAuthSession(null);
  }, []);

  const signOut = useCallback(async () => {
    try {
      if (authSession?.refreshToken) {
        await revokeRefreshToken(authSession.refreshToken);
      }
    } finally {
      clearAccessToken();
      setAuthSession(null);
    }
  }, [authSession]);

  const isDemo = !authSession && import.meta.env.DEV && role !== null;
  const user: DemoUser | null = authSession?.user ?? (isDemo && role ? DEMO_USERS[role] : null);

  const value = useMemo<DemoSessionContextValue>(
    () => ({
      user,
      isDemo,
      authSession,
      needsOnboarding: Boolean(user && !isDemo && user.mustChangePassword),
      demoRoleControls: isDemo,
      setDemoRole: (nextRole) => {
        if (isDemo) setRole(nextRole);
      },
      startSession,
      clearSession,
      signOut,
    }),
    [authSession, clearSession, isDemo, signOut, startSession, user],
  );

  return (
    <DemoSessionContext.Provider value={value}>
      {children}
    </DemoSessionContext.Provider>
  );
}
