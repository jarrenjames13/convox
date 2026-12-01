import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { UserRole } from "../types/api";
import type { AuthIdentityResponseDto, AuthTokenResponseDto } from "../types/api";
import {
  clearAccessToken,
  refreshAuthSession,
  revokeRefreshToken,
  setAccessToken,
} from "./api";
import { DemoSessionContext } from "./session-context";
import type { DemoSessionContextValue, DemoUser } from "./session-context";

const REFRESH_TOKEN_STORAGE_KEY = "convox.refresh-token";
let refreshInFlight:
  | { token: string; promise: ReturnType<typeof refreshAuthSession> }
  | undefined;

function readStoredRefreshToken(): string | null {
  try {
    return window.sessionStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredRefreshToken(token: string | null) {
  try {
    if (token) window.sessionStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, token);
    else window.sessionStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
  } catch {
    // The in-memory session remains usable when browser storage is unavailable.
  }
}

function restoreSession(token: string) {
  if (refreshInFlight?.token === token) return refreshInFlight.promise;
  const promise = refreshAuthSession(token).finally(() => {
    if (refreshInFlight?.promise === promise) refreshInFlight = undefined;
  });
  refreshInFlight = { token, promise };
  return promise;
}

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
  const [isRestoringSession, setIsRestoringSession] = useState(
    () => readStoredRefreshToken() !== null,
  );

  const startSession = useCallback((session: AuthTokenResponseDto) => {
    setAccessToken(session.accessToken);
    writeStoredRefreshToken(session.refreshToken);
    setAuthSession(session);
  }, []);

  const clearSession = useCallback(() => {
    clearAccessToken();
    writeStoredRefreshToken(null);
    setAuthSession(null);
  }, []);

  useEffect(() => {
    const refreshToken = readStoredRefreshToken();
    if (!refreshToken) {
      setIsRestoringSession(false);
      return;
    }

    let active = true;
    void restoreSession(refreshToken)
      .then((session) => {
        if (active) startSession(session);
      })
      .catch(() => {
        writeStoredRefreshToken(null);
      })
      .finally(() => {
        if (active) setIsRestoringSession(false);
      });

    return () => {
      active = false;
    };
  }, [startSession]);

  const signOut = useCallback(async () => {
    try {
      if (authSession?.refreshToken) {
        await revokeRefreshToken(authSession.refreshToken);
      }
    } finally {
      clearSession();
    }
  }, [authSession, clearSession]);

  const isDemo =
    !authSession &&
    !isRestoringSession &&
    import.meta.env.DEV &&
    role !== null;
  const user: DemoUser | null = authSession?.user ?? (isDemo && role ? DEMO_USERS[role] : null);

  const value = useMemo<DemoSessionContextValue>(
    () => ({
      user,
      isDemo,
      isRestoringSession,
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
    [
      authSession,
      clearSession,
      isDemo,
      isRestoringSession,
      signOut,
      startSession,
      user,
    ],
  );

  return (
    <DemoSessionContext.Provider value={value}>
      {children}
    </DemoSessionContext.Provider>
  );
}
