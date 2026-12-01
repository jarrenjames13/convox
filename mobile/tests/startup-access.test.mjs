import test from "node:test";
import assert from "node:assert/strict";
import { getStartupAccess } from "../src/lib/startup-access.mjs";

const requiredPolicy = {
  requiredUpdate: true,
  minimumSupportedBuild: 101,
  minimumRelease: {
    buildNumber: 101,
    downloadPath: "/mobile/releases/release-101/download",
  },
  latestRelease: {
    buildNumber: 101,
    downloadPath: "/mobile/releases/release-101/download",
  },
};

test("startup access stays gated until the initial policy check resolves", () => {
  assert.equal(
    getStartupAccess({
      policyCheckComplete: false,
      policy: null,
      installedBuild: "100",
    }),
    "checking",
  );
});

test("startup blocks when the resolved policy requires a newer available build", () => {
  assert.equal(
    getStartupAccess({
      policyCheckComplete: true,
      policy: requiredPolicy,
      installedBuild: "100",
    }),
    "blocked",
  );
});

test("startup fails open when the initial policy check fails without a policy", () => {
  assert.equal(
    getStartupAccess({
      policyCheckComplete: true,
      policy: null,
      installedBuild: "100",
    }),
    "allowed",
  );
});
