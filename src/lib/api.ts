import type {
  ApiErrorCode,
  ApiErrorResponseDto,
  AuthTokenResponseDto,
  CompleteOnboardingDto,
  CreateAdminDto,
  CreateAdminResponseDto,
  CreateAgentDto,
  CreateAgentResponseDto,
  CreateFirstSuperAdminDto,
  FirstSuperAdminCredentialsResponseDto,
  FacebookLinkStatusResponseDto,
  FacebookOAuthStartResponseDto,
  FacebookSessionTicketDto,
  LoginDto,
  SeedStatusResponseDto,
} from "../types/api";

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

export function getAccessToken() {
  return accessToken;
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
    cache: init.cache ?? "no-store",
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

export function getSeedStatus() {
  return apiRequest<SeedStatusResponseDto>("/seed/status");
}

export function createFirstSuperAdmin(input: CreateFirstSuperAdminDto) {
  return apiRequest<FirstSuperAdminCredentialsResponseDto>(
    "/seed/super-admin",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function signIn(input: LoginDto) {
  return apiRequest<AuthTokenResponseDto>("/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function completeOnboarding(input: CompleteOnboardingDto) {
  return apiRequest<AuthTokenResponseDto>("/auth/onboarding", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function startFacebookLogin() {
  return apiRequest<FacebookOAuthStartResponseDto>("/auth/facebook/login", {
    method: "POST",
  });
}

export function startFacebookLink() {
  return apiRequest<FacebookOAuthStartResponseDto>("/auth/facebook/link", {
    method: "POST",
  });
}

export function exchangeFacebookSessionTicket(input: FacebookSessionTicketDto) {
  return apiRequest<AuthTokenResponseDto>("/auth/facebook/session", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getFacebookLinkStatus() {
  return apiRequest<FacebookLinkStatusResponseDto>("/auth/facebook/status");
}

export function unlinkFacebook() {
  return apiRequest<void>("/auth/facebook/link", { method: "DELETE" });
}

export function createAgent(input: CreateAgentDto) {
  return apiRequest<CreateAgentResponseDto>("/agents", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function createAdmin(input: CreateAdminDto) {
  return apiRequest<CreateAdminResponseDto>("/users/admins", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function revokeRefreshToken(refreshToken: string) {
  return apiRequest<void>("/auth/logout", {
    method: "POST",
    body: JSON.stringify({ refreshToken }),
  });
}
