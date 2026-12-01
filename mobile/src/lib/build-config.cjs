function getApiBaseUrl(environment = process.env) {
  const apiBaseUrl = (environment.EXPO_PUBLIC_API_BASE_URL || "").trim();

  if (environment.EAS_BUILD_PROFILE !== "production") return apiBaseUrl;
  if (!apiBaseUrl) {
    throw new Error(
      "EXPO_PUBLIC_API_BASE_URL is required for production builds.",
    );
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(apiBaseUrl);
  } catch {
    throw new Error(
      "EXPO_PUBLIC_API_BASE_URL must be an absolute HTTPS URL for production builds.",
    );
  }
  if (parsedUrl.protocol !== "https:") {
    throw new Error(
      "EXPO_PUBLIC_API_BASE_URL must use HTTPS for production builds.",
    );
  }
  if (parsedUrl.username || parsedUrl.password) {
    throw new Error(
      "EXPO_PUBLIC_API_BASE_URL must not contain credentials.",
    );
  }

  return apiBaseUrl;
}

module.exports = { getApiBaseUrl };
