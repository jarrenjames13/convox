import test from "node:test";
import assert from "node:assert/strict";
import { evaluateUpdatePolicy, parseBuildNumber } from "../src/lib/update-policy.mjs";

const release = (buildNumber, downloadPath = "/mobile/releases/rel-1/download") => ({
  id: "rel-1",
  version: "1.2.0",
  buildNumber,
  releaseNotes: "Stability improvements",
  publishedAt: "2026-12-01T00:00:00.000Z",
  minimumOsVersion: null,
  packageName: "com.convox.messenger",
  sha256: "a".repeat(64),
  sizeBytes: 100,
  signingCertificateSha256: "b".repeat(64),
  downloadPath,
});

test("build numbers compare numerically and reject nonnumeric values", () => {
  assert.equal(parseBuildNumber("100"), 100);
  assert.equal(parseBuildNumber(12), 12);
  assert.equal(parseBuildNumber("12x"), null);
  assert.equal(parseBuildNumber(-1), null);
});

test("a forced update blocks only when its minimum build has an available release", () => {
  const policy = {
    requiredUpdate: true,
    minimumSupportedBuild: 101,
    minimumRelease: release(101),
    latestRelease: release(120),
  };

  assert.equal(evaluateUpdatePolicy(policy, "99").blocked, true);
  assert.equal(evaluateUpdatePolicy(policy, "101").blocked, false);
  assert.equal(evaluateUpdatePolicy(policy, "99").requiredRelease.buildNumber, 101);
});

test("an unavailable forced build never blocks, and a failed check has no policy", () => {
  const policy = {
    requiredUpdate: true,
    minimumSupportedBuild: 101,
    minimumRelease: null,
    latestRelease: release(120),
  };

  assert.equal(evaluateUpdatePolicy(policy, "99").blocked, false);
  assert.equal(evaluateUpdatePolicy(null, "99").blocked, false);
});

test("a newer build is optional until the server enables a minimum", () => {
  const policy = {
    requiredUpdate: false,
    minimumSupportedBuild: null,
    minimumRelease: null,
    latestRelease: release(101),
  };

  assert.equal(evaluateUpdatePolicy(policy, "100").optional, true);
  assert.equal(evaluateUpdatePolicy(policy, "101").optional, false);
});

test("a release without a download destination cannot force or suggest an update", () => {
  const policy = {
    requiredUpdate: true,
    minimumSupportedBuild: 101,
    minimumRelease: release(101, null),
    latestRelease: release(101, ""),
  };

  assert.deepEqual(evaluateUpdatePolicy(policy, "100"), {
    blocked: false,
    optional: false,
    requiredRelease: null,
    latestRelease: null,
  });
});
