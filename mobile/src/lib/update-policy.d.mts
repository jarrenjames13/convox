export interface MobileRelease {
  id: string;
  version: string;
  buildNumber: number;
  releaseNotes: string;
  publishedAt: string | null;
  minimumOsVersion: string | null;
  packageName: string;
  sha256: string;
  sizeBytes: number;
  signingCertificateSha256: string;
  downloadPath: string | null;
}

export interface MobileUpdatePolicy {
  platform: "android";
  channel: "production" | "preview";
  latestRelease: MobileRelease | null;
  requiredUpdate: boolean;
  minimumSupportedBuild: number | null;
  minimumRelease: MobileRelease | null;
}

export function parseBuildNumber(value: unknown): number | null;
export function evaluateUpdatePolicy(
  policy: MobileUpdatePolicy | null,
  installedBuild: string | number | null,
): {
  blocked: boolean;
  optional: boolean;
  requiredRelease: MobileRelease | null;
  latestRelease: MobileRelease | null;
};
