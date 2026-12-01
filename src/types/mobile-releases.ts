export type MobileChannel = "production" | "preview";
export type MobileReleaseStatus = "DRAFT" | "PUBLISHED" | "RETIRED";
export type MobileReleaseVerificationState = "UNVERIFIED" | "VERIFIED_MANUAL";

export interface MobileRelease {
  id: string;
  platform: "android";
  channel: MobileChannel;
  version: string;
  buildNumber: number;
  releaseNotes: string;
  publishedAt: string | null;
  minimumOsVersion: string | null;
  packageName: string;
  sha256: string;
  sizeBytes: number;
  signingCertificateSha256: string;
  externalUrl?: string;
  downloadPath: string | null;
  status: MobileReleaseStatus;
  verificationState: MobileReleaseVerificationState;
  verificationMessage?: string | null;
}

export interface MobileUpdatePolicy {
  platform: "android";
  channel: MobileChannel;
  latestRelease: MobileRelease | null;
  requiredUpdate: boolean;
  minimumSupportedBuild: number | null;
  minimumRelease: MobileRelease | null;
}

export interface CreateMobileReleaseDraftDto {
  platform: "android";
  channel: MobileChannel;
  version: string;
  buildNumber: number;
  releaseNotes: string;
  minimumOsVersion?: string;
  packageName: string;
  sha256: string;
  sizeBytes: number;
  signingCertificateSha256: string;
  externalUrl: string;
}

export interface VerifyMobileReleaseDto {
  packageName: string;
  version: string;
  buildNumber: number;
  sha256: string;
  sizeBytes: number;
  signingCertificateSha256: string;
  externalAccessVerified: true;
}

export interface UpdateMobilePolicyDto {
  platform: "android";
  channel: MobileChannel;
  minimumSupportedBuild: number | null;
  reason: string;
}

export interface PublishMobileReleaseDto {
  reason: string;
}
