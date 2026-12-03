import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Outlet } from "react-router-dom";
import { DemoSessionContext, useSession } from "../lib/session-context";

export function PreviewWorkspace() {
  const session = useSession();
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
  }));

  if (!session.isDemo) return <Outlet />;

  return (
    <QueryClientProvider client={client}>
      <DemoSessionContext.Provider value={{ ...session, isDemo: false }}>
        <Outlet />
      </DemoSessionContext.Provider>
    </QueryClientProvider>
  );
}
