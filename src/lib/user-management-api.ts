import { apiRequest } from "./api";
import type { AuthIdentityResponseDto } from "../types/api";

type AccountName = { firstName: string; lastName: string };

export function listAdminAccounts() {
  return apiRequest<AuthIdentityResponseDto[]>("/users/admins");
}

export function updateAgentWorkloadLimit(id: string, maxActiveConversations: number) {
  return apiRequest(`/agents/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ maxActiveConversations }),
  });
}

export function updateManagedAccount(
  id: string,
  role: "ADMIN" | "AGENT",
  changes: AccountName | { isActive: boolean },
) {
  const key = encodeURIComponent(id);
  const path = role === "ADMIN"
    ? `/users/admins/${key}`
    : `/agents/${key}${"isActive" in changes ? "/status" : ""}`;

  return apiRequest(path, { method: "PATCH", body: JSON.stringify(changes) });
}
