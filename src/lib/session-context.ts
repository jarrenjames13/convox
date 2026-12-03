import { createContext, useContext } from "react";
import type {
  AuthIdentityResponseDto,
  AuthTokenResponseDto,
  UserRole,
} from "../types/api";

export type SessionUser = AuthIdentityResponseDto;
export type DemoUser = SessionUser;

export type DemoSessionContextValue = {
  user: SessionUser | null;
  isDemo: boolean;
  isRestoringSession: boolean;
  authSession: AuthTokenResponseDto | null;
  needsOnboarding: boolean;
  demoRoleControls: boolean;
  enterPreview: () => void;
  exitPreview: () => void;
  setDemoRole: (role: UserRole) => void;
  startSession: (session: AuthTokenResponseDto) => void;
  updateSessionUser: (user: SessionUser) => void;
  clearSession: () => void;
  signOut: () => Promise<void>;
};

export const DemoSessionContext = createContext<DemoSessionContextValue | null>(
  null,
);

export function useDemoSession() {
  const context = useContext(DemoSessionContext);
  if (!context) {
    throw new Error("useDemoSession must be used inside DemoSessionProvider.");
  }
  return context;
}

export const useSession = useDemoSession;
