import test from "node:test";
import assert from "node:assert/strict";
import { ApiError, ConvoxApiClient } from "../src/lib/api-client.mjs";

function createStorage() {
  const values = new Map();
  return {
    values,
    async getItemAsync(key) { return values.get(key) || null; },
    async setItemAsync(key, value) { values.set(key, value); },
    async deleteItemAsync(key) { values.delete(key); },
  };
}

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const session = (accessToken, refreshToken) => ({
  accessToken,
  refreshToken,
  tokenType: "Bearer",
  expiresIn: 900,
  user: { id: "user-1", username: "agent", role: "AGENT", mustChangePassword: false },
});

test("refresh token is stored securely while access token remains in memory", async () => {
  const storage = createStorage();
  const api = new ConvoxApiClient({
    baseUrl: "https://convox.example/api/v1",
    storage,
    fetchImpl: async () => jsonResponse(session("access-1", "refresh-1")),
  });

  await api.login("agent", "password");
  assert.equal(storage.values.get("convox.mobile.refresh-token"), "refresh-1");
  assert.equal(api.accessToken, "access-1");
});

test("expired access token rotates refresh token and retries the request once", async () => {
  const storage = createStorage();
  const calls = [];
  const api = new ConvoxApiClient({
    baseUrl: "https://convox.example/api/v1",
    storage,
    fetchImpl: async (url, init) => {
      calls.push({ url, authorization: init.headers.Authorization, body: init.body });
      if (url.endsWith("/private") && init.headers.Authorization === "Bearer access-old") {
        return jsonResponse({ error: { message: "expired", code: "UNAUTHORIZED" } }, 401);
      }
      if (url.endsWith("/auth/refresh")) return jsonResponse(session("access-new", "refresh-new"));
      return jsonResponse({ ok: true });
    },
  });
  await api.setSession(session("access-old", "refresh-old"));

  const value = await api.request("/private");
  assert.deepEqual(value, { ok: true });
  assert.equal(storage.values.get("convox.mobile.refresh-token"), "refresh-new");
  assert.equal(calls.filter((call) => call.url.endsWith("/private")).length, 2);
  assert.equal(calls.at(-1).authorization, "Bearer access-new");
});

test("conversation access denial stays a 403 without clearing the signed-in session", async () => {
  const storage = createStorage();
  let expired = 0;
  let refreshCalls = 0;
  const api = new ConvoxApiClient({
    baseUrl: "https://convox.example/api/v1",
    storage,
    fetchImpl: async (url) => {
      if (url.endsWith("/auth/refresh")) refreshCalls += 1;
      return jsonResponse({ error: { message: "No longer assigned", code: "FORBIDDEN" } }, 403);
    },
  });
  api.setSessionExpiredHandler(() => { expired += 1; });
  await api.setSession(session("access-1", "refresh-1"));

  await assert.rejects(api.request("/conversations/conv-1"), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 403);
    return true;
  });
  assert.equal(expired, 0);
  assert.equal(refreshCalls, 0);
  assert.equal(storage.values.get("convox.mobile.refresh-token"), "refresh-1");
});

test("invalid refresh token clears local credentials and signals session expiry", async () => {
  const storage = createStorage();
  let expired = 0;
  const api = new ConvoxApiClient({
    baseUrl: "https://convox.example/api/v1",
    storage,
    fetchImpl: async (url) => url.endsWith("/auth/refresh")
      ? jsonResponse({ error: { message: "Invalid refresh token", code: "UNAUTHORIZED" } }, 401)
      : jsonResponse({ error: { message: "Expired", code: "UNAUTHORIZED" } }, 401),
  });
  api.setSessionExpiredHandler(() => { expired += 1; });
  await api.setSession(session("access-old", "refresh-old"));

  await assert.rejects(api.request("/private"));
  assert.equal(storage.values.has("convox.mobile.refresh-token"), false);
  assert.equal(expired, 1);
});

test("a transient network failure during refresh preserves the stored token", async () => {
  const storage = createStorage();
  let expired = 0;
  const api = new ConvoxApiClient({
    baseUrl: "https://convox.example/api/v1",
    storage,
    fetchImpl: async (url) => {
      if (url.endsWith("/auth/refresh")) throw new TypeError("Network request failed");
      return jsonResponse({ error: { message: "Expired", code: "UNAUTHORIZED" } }, 401);
    },
  });
  api.setSessionExpiredHandler(() => { expired += 1; });
  await api.setSession(session("access-old", "refresh-old"));

  await assert.rejects(api.request("/private"), /Network request failed/);
  assert.equal(storage.values.get("convox.mobile.refresh-token"), "refresh-old");
  assert.equal(expired, 0);
});

test("release API paths do not duplicate the configured /api/v1 base", () => {
  const api = new ConvoxApiClient({
    baseUrl: "https://convox.example/api/v1",
    storage: createStorage(),
    fetchImpl: async () => jsonResponse({}),
  });

  assert.equal(
    api.absoluteUrl("/api/v1/mobile/releases/release-1/download"),
    "https://convox.example/api/v1/mobile/releases/release-1/download",
  );
  assert.equal(
    api.absoluteUrl("/mobile/releases/release-1/download"),
    "https://convox.example/api/v1/mobile/releases/release-1/download",
  );
  assert.equal(api.absoluteUrl("https://cdn.example/app.apk"), "https://cdn.example/app.apk");
});
