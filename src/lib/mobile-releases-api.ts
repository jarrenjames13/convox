import { apiRequest } from "./api";
import type {
  CreateMobileReleaseDraftDto,
  MobileChannel,
  MobileRelease,
  MobileUpdatePolicy,
  PublishMobileReleaseDto,
  UpdateMobilePolicyDto,
  VerifyMobileReleaseDto,
} from "../types/mobile-releases";

export function getMobileReleases(channel: MobileChannel = "production") {
  return apiRequest<MobileRelease[]>(`/mobile/releases?platform=android&channel=${channel}`);
}

export function getMobileReleasesForManagement(
  channel: MobileChannel = "production",
) {
  return apiRequest<MobileRelease[]>(
    `/mobile/releases/manage?platform=android&channel=${channel}`,
  );
}

export function getMobileUpdatePolicy(
  channel: MobileChannel = "production",
) {
  return apiRequest<MobileUpdatePolicy>(
    `/mobile/update-policy?platform=android&channel=${channel}`,
  );
}

export function createMobileReleaseDraft(input: CreateMobileReleaseDraftDto) {
  return apiRequest<MobileRelease>("/mobile/releases", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function verifyMobileRelease(
  releaseId: string,
  input: VerifyMobileReleaseDto,
) {
  return apiRequest<MobileRelease>(
    `/mobile/releases/${encodeURIComponent(releaseId)}/verify`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function publishMobileRelease(
  releaseId: string,
  input: PublishMobileReleaseDto,
) {
  return apiRequest<MobileRelease>(
    `/mobile/releases/${encodeURIComponent(releaseId)}/publish`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function updateMobileUpdatePolicy(input: UpdateMobilePolicyDto) {
  return apiRequest<MobileUpdatePolicy>("/mobile/update-policy", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}
