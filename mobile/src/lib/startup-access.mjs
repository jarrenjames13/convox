import { evaluateUpdatePolicy } from "./update-policy.mjs";

export function getStartupAccess({ policyCheckComplete, policy, installedBuild }) {
  if (!policyCheckComplete) return "checking";
  return evaluateUpdatePolicy(policy, installedBuild).blocked ? "blocked" : "allowed";
}
