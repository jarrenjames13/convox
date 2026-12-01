const easProjectId = process.env.EAS_PROJECT_ID || undefined;
const { getApiBaseUrl } = require("./src/lib/build-config.cjs");
const apiBaseUrl = getApiBaseUrl(process.env);

module.exports = {
  name: "Convox",
  slug: "convox-mobile",
  scheme: "convox",
  version: "0.1.0",
  orientation: "portrait",
  userInterfaceStyle: "light",
  newArchEnabled: true,
  runtimeVersion: { policy: "fingerprint" },
  updates: {
    enabled: Boolean(easProjectId),
    ...(easProjectId ? { url: `https://u.expo.dev/${easProjectId}` } : {}),
    checkAutomatically: "ON_LOAD",
    fallbackToCacheTimeout: 0,
  },
  android: {
    package: "com.convox.messenger",
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: "#f5f7fb",
    },
  },
  ios: {
    bundleIdentifier: "com.convox.messenger",
    buildNumber: "1",
  },
  plugins: ["expo-secure-store", "expo-system-ui", "expo-updates"],
  extra: {
    apiBaseUrl,
    eas: easProjectId ? { projectId: easProjectId } : undefined,
  },
};
