import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { UserRole } from "../types/api";
import type { AuthIdentityResponseDto, AuthTokenResponseDto } from "../types/api";
import {
  ApiError,
  clearAccessToken,
  refreshAuthSession,
  registerSessionRefresh,
  revokeRefreshToken,
  setAccessToken,
  setPreviewApiEnabled,
} from "./api";
import { DemoSessionContext } from "./session-context";
import type { DemoSessionContextValue, DemoUser } from "./session-context";

const REFRESH_TOKEN_STORAGE_KEY = "convox.refresh-token";
const PREVIEW_STORAGE_KEY = "convox.preview";

function readPreview(): UserRole | null {
  try {
    const saved = window.sessionStorage.getItem(PREVIEW_STORAGE_KEY);
    if (saved === "ADMIN" || saved === "AGENT") return saved;
    return saved === "SUPER_ADMIN" || saved === "1" ? "SUPER_ADMIN" : null;
  } catch {
    return null;
  }
}

function persistPreview(role: UserRole | null) {
  try {
    if (role) window.sessionStorage.setItem(PREVIEW_STORAGE_KEY, role);
    else window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
  } catch {
    // Keep the opt-in in memory when browser storage is unavailable.
  }
}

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
    id: "40000000-0000-4000-8000-000000000001",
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
  const [role, setRole] = useState<UserRole | null>(readPreview);
  const [authSession, setAuthSession] = useState<AuthTokenResponseDto | null>(null);
  const refreshToken = useRef(readStoredRefreshToken());
  const refreshInFlight = useRef<{ token: string; promise: Promise<void> } | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(
    () => refreshToken.current !== null,
  );

  const exitPreview = useCallback(() => {
    persistPreview(null);
    setRole(null);
  }, []);

  const enterPreview = useCallback(() => {
    persistPreview("SUPER_ADMIN");
    setRole("SUPER_ADMIN");
  }, []);

  const applySession = useCallback((session: AuthTokenResponseDto) => {
    setAccessToken(session.accessToken);
    refreshToken.current = session.refreshToken;
    writeStoredRefreshToken(session.refreshToken);
    exitPreview();
    setAuthSession(session);
  }, [exitPreview]);

  const startSession = useCallback((session: AuthTokenResponseDto) => {
    clearAccessToken();
    applySession(session);
  }, [applySession]);

  const updateSessionUser = useCallback((user: DemoUser) => {
    setAuthSession((session) =>
      session?.user.id === user.id ? { ...session, user } : session,
    );
  }, []);

  const clearSession = useCallback(() => {
    clearAccessToken();
    refreshToken.current = null;
    writeStoredRefreshToken(null);
    setAuthSession(null);
  }, []);

  const refresh = useCallback((): Promise<void> => {
    const token = refreshToken.current;
    if (!token) return Promise.resolve();
    if (refreshInFlight.current?.token === token) return refreshInFlight.current.promise;

    const promise = refreshAuthSession(token)
      .then((session) => {
        if (refreshToken.current === token) applySession(session);
      })
      .catch((error: unknown) => {
        if (refreshToken.current === token && error instanceof ApiError && error.status === 401) {
          clearSession();
        }
        throw error;
      })
      .finally(() => {
        if (refreshInFlight.current?.promise === promise) refreshInFlight.current = null;
      });
    refreshInFlight.current = { token, promise };
    return promise;
  }, [applySession, clearSession]);

  useEffect(() => registerSessionRefresh(refresh), [refresh]);

  useEffect(() => {
    let active = true;
    void refresh().catch(() => undefined).finally(() => {
      if (active) setIsRestoringSession(false);
    });
    return () => { active = false; };
  }, [refresh]);

  const currentRefreshToken = authSession?.refreshToken;
  const currentTokenLifetime = authSession?.expiresIn;
  useEffect(() => {
    if (!currentRefreshToken || !currentTokenLifetime || currentTokenLifetime <= 0) return;
    let active = true;
    const lifetime = currentTokenLifetime * 1000;
    const earlyRefresh = Math.min(lifetime * 0.1, 30_000);
    let timer = window.setTimeout(renew, lifetime - earlyRefresh);

    function renew() {
      void refresh().catch(() => {
        if (active && refreshToken.current === currentRefreshToken) {
          timer = window.setTimeout(renew, 15_000);
        }
      });
    }

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [currentRefreshToken, currentTokenLifetime, refresh]);

  const signOut = useCallback(async () => {
    const token = refreshToken.current;
    clearSession();
    exitPreview();
    if (token) await revokeRefreshToken(token);
  }, [clearSession, exitPreview]);

  const isDemo = !authSession && !isRestoringSession && role !== null;
  useLayoutEffect(() => setPreviewApiEnabled(isDemo), [isDemo]);
  const user: DemoUser | null = authSession?.user ?? (isDemo && role ? DEMO_USERS[role] : null);

  const value = useMemo<DemoSessionContextValue>(
    () => ({
      user,
      isDemo,
      isRestoringSession,
      authSession,
      needsOnboarding: Boolean(user && !isDemo && user.mustChangePassword),
      demoRoleControls: isDemo,
      enterPreview,
      exitPreview,
      setDemoRole: (nextRole) => {
        if (!isDemo) return;
        persistPreview(nextRole);
        setRole(nextRole);
      },
      startSession,
      updateSessionUser,
      clearSession,
      signOut,
    }),
    [
      authSession,
      clearSession,
      enterPreview,
      exitPreview,
      isDemo,
      isRestoringSession,
      signOut,
      startSession,
      updateSessionUser,
      user,
    ],
  );

  return (
    <DemoSessionContext.Provider value={value}>
      {children}
    </DemoSessionContext.Provider>
  );
}
