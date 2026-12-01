import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { getApiBaseUrl } = require("../src/lib/build-config.cjs");

test("production builds require an API base URL", () => {
  assert.throws(
    () => getApiBaseUrl({ EAS_BUILD_PROFILE: "production" }),
    /EXPO_PUBLIC_API_BASE_URL is required/,
  );
});

test("production builds reject HTTP API URLs", () => {
  assert.throws(
    () =>
      getApiBaseUrl({
        EAS_BUILD_PROFILE: "production",
        EXPO_PUBLIC_API_BASE_URL: "http://api.example.com/api/v1",
      }),
    /must use HTTPS/,
  );
});

test("production builds accept absolute HTTPS API URLs", () => {
  assert.equal(
    getApiBaseUrl({
      EAS_BUILD_PROFILE: "production",
      EXPO_PUBLIC_API_BASE_URL: "https://api.example.com/api/v1/",
    }),
    "https://api.example.com/api/v1/",
  );
});

test("development profiles accept reachable local HTTP API URLs", () => {
  assert.equal(
    getApiBaseUrl({
      EAS_BUILD_PROFILE: "development",
      EXPO_PUBLIC_API_BASE_URL: "http://10.0.2.2:3000/api/v1",
    }),
    "http://10.0.2.2:3000/api/v1",
  );
});

test("production API URLs cannot embed credentials", () => {
  assert.throws(
    () =>
      getApiBaseUrl({
        EAS_BUILD_PROFILE: "production",
        EXPO_PUBLIC_API_BASE_URL: "https://agent:secret@api.example.com/api/v1",
      }),
    /must not contain credentials/,
  );
});
