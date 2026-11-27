import { useMemo, useState, type ReactNode } from "react";
import type { UserRole } from "../types/api";
import { DemoSessionContext } from "./session-context";
import type { DemoSessionContextValue, DemoUser } from "./session-context";

const DEMO_USERS: Record<UserRole, DemoUser> = {
  SUPER_ADMIN: {
    id: "demo-super-admin",
    username: "demo.superadmin",
    fullName: "Alex Morgan",
    role: "SUPER_ADMIN",
  },
  ADMIN: {
    id: "demo-admin",
    username: "demo.admin",
    fullName: "Jamie Rivera",
    role: "ADMIN",
  },
  AGENT: {
    id: "demo-agent",
    username: "demo.agent",
    fullName: "Taylor Kim",
    role: "AGENT",
  },
};

export function DemoSessionProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<UserRole | null>(() =>
    import.meta.env.DEV ? "SUPER_ADMIN" : null,
  );
  const value = useMemo<DemoSessionContextValue>(
    () => ({
      user: role ? DEMO_USERS[role] : null,
      demoRoleControls: import.meta.env.DEV,
      setDemoRole: (nextRole) => {
        if (import.meta.env.DEV) setRole(nextRole);
      },
    }),
    [role],
  );

  return (
    <DemoSessionContext.Provider value={value}>
      {children}
    </DemoSessionContext.Provider>
  );
}
