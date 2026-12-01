export function parseBuildNumber(value) {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value !== "string" || !/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value.trim());
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function hasDownloadDestination(release) {
  return (
    release &&
    typeof release.downloadPath === "string" &&
    release.downloadPath.trim().length > 0 &&
    parseBuildNumber(release.buildNumber) !== null
  );
}

export function evaluateUpdatePolicy(policy, installedBuild) {
  const current = parseBuildNumber(installedBuild);
  if (!policy || current === null) {
    return { blocked: false, optional: false, requiredRelease: null, latestRelease: null };
  }

  const minimum = parseBuildNumber(policy.minimumSupportedBuild);
  const requiredRelease = hasDownloadDestination(policy.minimumRelease)
    ? policy.minimumRelease
    : null;
  const latestRelease = hasDownloadDestination(policy.latestRelease)
    ? policy.latestRelease
    : null;
  const verifiedMinimumAvailable =
    requiredRelease !== null && minimum !== null &&
    parseBuildNumber(requiredRelease.buildNumber) >= minimum;
  const blocked =
    policy.requiredUpdate === true &&
    verifiedMinimumAvailable &&
    current < minimum;
  const optional =
    !blocked && latestRelease !== null &&
    parseBuildNumber(latestRelease.buildNumber) > current;

  return {
    blocked,
    optional,
    requiredRelease: blocked ? requiredRelease : null,
    latestRelease: optional ? latestRelease : null,
  };
}
