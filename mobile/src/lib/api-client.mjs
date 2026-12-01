const REFRESH_TOKEN_KEY = "convox.mobile.refresh-token";

export class ApiError extends Error {
  constructor(message, status, code = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export class ConvoxApiClient {
  constructor({ baseUrl, storage, fetchImpl = fetch }) {
    this.baseUrl = (baseUrl || "").replace(/\/$/, "");
    this.storage = storage;
    this.fetchImpl = fetchImpl;
    this.accessToken = null;
    this.refreshToken = null;
    this.refreshing = null;
    this.onSessionExpired = () => {};
  }

  setSessionExpiredHandler(handler) {
    this.onSessionExpired = handler || (() => {});
  }

  async setSession(session) {
    if (!session?.accessToken || !session?.refreshToken || !session?.user) {
      throw new Error("The sign-in response did not contain a complete session.");
    }
    try {
      await this.storage.setItemAsync(REFRESH_TOKEN_KEY, session.refreshToken);
    } catch {
      this.accessToken = null;
      this.refreshToken = null;
      try {
        await this.storage.deleteItemAsync(REFRESH_TOKEN_KEY);
      } catch {
        // Ignore a second native storage failure.
      }
      throw new Error("Secure session storage is unavailable on this device.");
    }
    this.accessToken = session.accessToken;
    this.refreshToken = session.refreshToken;
    return session;
  }

  async clearSession() {
    this.accessToken = null;
    this.refreshToken = null;
    try {
      await this.storage.deleteItemAsync(REFRESH_TOKEN_KEY);
    } catch {
      // The in-memory session is cleared even if native secure storage fails.
    }
  }

  async restoreSession() {
    let storedRefreshToken;
    try {
      storedRefreshToken = await this.storage.getItemAsync(REFRESH_TOKEN_KEY);
    } catch {
      await this.clearSession();
      return null;
    }
    if (!storedRefreshToken) return null;
    this.refreshToken = storedRefreshToken;
    try {
      return await this.refreshSession();
    } catch {
      return null;
    }
  }

  async login(identifier, password) {
    const session = await this.request("/auth/login", {
      method: "POST",
      body: { identifier, password },
      anonymous: true,
      allowRefresh: false,
    });
    return this.setSession(session);
  }

  async completeOnboarding(input) {
    const session = await this.request("/auth/onboarding", {
      method: "PATCH",
      body: input,
      allowRefresh: false,
    });
    return this.setSession(session);
  }

  async logout() {
    const refreshToken = this.refreshToken;
    if (refreshToken && this.baseUrl) {
      try {
        await this.fetchImpl(this.url("/auth/logout"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
      } catch {
        // Local logout does not depend on network availability.
      }
    }
    await this.clearSession();
  }

  async getUser() {
    return this.request("/auth/me");
  }

  async getUpdatePolicy(channel = "production") {
    return this.request(
      `/mobile/update-policy?platform=android&channel=${encodeURIComponent(channel)}`,
      { anonymous: true, allowRefresh: false },
    );
  }

  async getInboxPages() {
    return this.request("/agents/me/inbox-pages");
  }

  async listConversations(pageId) {
    const query = pageId ? `?pageId=${encodeURIComponent(pageId)}` : "";
    return this.request(`/conversations${query}`);
  }

  async getConversation(id) {
    return this.request(`/conversations/${encodeURIComponent(id)}`);
  }

  async getMessages(id) {
    return this.request(
      `/conversations/${encodeURIComponent(id)}/messages?limit=50`,
    );
  }

  async getReplyEligibility(id) {
    return this.request(
      `/conversations/${encodeURIComponent(id)}/reply-eligibility`,
    );
  }

  async sendReply(id, text, requestId) {
    return this.request(`/conversations/${encodeURIComponent(id)}/messages`, {
      method: "POST",
      body: { text, requestId },
    });
  }

  async getAttempt(id, requestId) {
    return this.request(
      `/conversations/${encodeURIComponent(id)}/message-attempts/${encodeURIComponent(requestId)}`,
    );
  }

  async request(path, { method = "GET", body, anonymous = false, allowRefresh = true } = {}) {
    if (!this.baseUrl) {
      throw new Error("Set EXPO_PUBLIC_API_BASE_URL before signing in.");
    }

    let response = await this.fetchRequest(path, { method, body, anonymous });
    if (response.status === 401 && !anonymous && allowRefresh && this.refreshToken) {
      try {
        await this.refreshSession();
        response = await this.fetchRequest(path, { method, body, anonymous: false });
      } catch (error) {
        throw error;
      }
    }

    if (!response.ok) {
      const error = await this.toApiError(response);
      if (response.status === 401 && !anonymous) {
        await this.clearSession();
        this.onSessionExpired();
      }
      throw error;
    }
    if (response.status === 204) return undefined;
    return response.json();
  }

  async refreshSession() {
    if (this.refreshing) return this.refreshing;
    if (!this.refreshToken) throw new ApiError("Your session expired. Sign in again.", 401, "UNAUTHORIZED");

    const refreshToken = this.refreshToken;
    this.refreshing = (async () => {
      const response = await this.fetchRequest("/auth/refresh", {
        method: "POST",
        body: { refreshToken },
        anonymous: true,
      });
      if (!response.ok) {
        throw await this.toApiError(response);
      }
      const session = await response.json();
      await this.setSession(session);
      return session;
    })().catch(async (error) => {
      if (error instanceof ApiError && [400, 401, 403].includes(error.status)) {
        await this.clearSession();
        this.onSessionExpired();
      }
      throw error;
    }).finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  absoluteUrl(path) {
    if (/^https:\/\//i.test(path)) return path;
    const route = path.startsWith("/") ? path : `/${path}`;
    try {
      const base = new URL(this.baseUrl);
      const apiBasePath = base.pathname.replace(/\/$/, "");
      if (apiBasePath && (route === apiBasePath || route.startsWith(`${apiBasePath}/`))) {
        return `${base.origin}${route}`;
      }
    } catch {
      // Invalid base URLs are reported by request(); keep link construction predictable.
    }
    return `${this.baseUrl}${route}`;
  }

  url(path) {
    return this.absoluteUrl(path);
  }

  async fetchRequest(path, { method, body, anonymous }) {
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (!anonymous && this.accessToken) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }
    return this.fetchImpl(this.url(path), {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  }

  async toApiError(response) {
    const envelope = await response.json().catch(() => null);
    return new ApiError(
      envelope?.error?.message || `The request failed (${response.status}).`,
      response.status,
      envelope?.error?.code || null,
    );
  }
}
