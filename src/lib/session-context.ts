import { createContext, useContext } from "react";
import type { UserRole } from "../types/api";

export type DemoUser = {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
};

export type DemoSessionContextValue = {
  user: DemoUser | null;
  demoRoleControls: boolean;
  setDemoRole: (role: UserRole) => void;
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
