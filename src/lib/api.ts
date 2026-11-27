import type { ApiErrorCode, ApiErrorResponseDto } from "../types/api";

export type ApiErrorPayload = ApiErrorResponseDto["error"];

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: ApiErrorCode,
    readonly details?: Record<string, unknown> | null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(
  /\/$/,
  "",
);

let accessToken: string | undefined;

export function setAccessToken(token: string | undefined) {
  accessToken = token;
}

export function clearAccessToken() {
  accessToken = undefined;
}

export function apiUrl(path: string) {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(apiUrl(path), {
    ...init,
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    const envelope = (await response
      .json()
      .catch(() => null)) as ApiErrorResponseDto | null;
    const payload = envelope?.error;
    throw new ApiError(
      payload?.message || `The request failed (${response.status}).`,
      response.status,
      payload?.code,
      payload?.details,
    );
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
