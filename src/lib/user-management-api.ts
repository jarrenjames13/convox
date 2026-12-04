import { apiRequest } from "./api";
import type { AuthIdentityResponseDto } from "../types/api";

export function checkManagedUsername(username: string, signal: AbortSignal) {
  return apiRequest<{ available: boolean }>("/users/managed/username-availability", {
    method: "POST", body: JSON.stringify({ username }), signal,
  });
}

export function regenerateManagedCredentials(id: string) {
  return apiRequest<{ username: string; temporaryPassword: string; signInUrl?: string | null }>(
    `/users/managed/${encodeURIComponent(id)}/temporary-credentials`, { method: "POST" },
  );
}

export function getManagedAccountRemovalImpact(id: string) {
  return apiRequest<{ openConversations: number }>(`/users/managed/${encodeURIComponent(id)}/removal-impact`);
}

export function deleteManagedAccount(id: string) {
  return apiRequest<void>(`/users/managed/${encodeURIComponent(id)}`, { method: "DELETE" });
}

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
