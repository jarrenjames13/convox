# Convox Mobile

Android-first React Native app for signed-in Convox agents. It uses the existing Convox `/api/v1` contracts for username/email sign-in, required onboarding, assigned inbox pages, conversation history, server-derived reply eligibility, idempotent replies, and refresh-token rotation.

## Local setup

Use Node.js 22.13 or newer and pnpm 11. From this directory:

```sh
cp .env.example .env
# Set EXPO_PUBLIC_API_BASE_URL to the API base that the device can reach.
pnpm install
pnpm test
pnpm typecheck
pnpm verify
pnpm exec expo start
```

For the Android emulator, the local API example is `http://10.0.2.2:3000/api/v1`. A physical device must use the development machine's reachable address. Development profiles allow HTTP for local APIs. The production EAS profile requires an absolute HTTPS API URL and fails during config evaluation if it is missing or invalid. The app refuses to sign in when the API base is empty; no test credentials or endpoints are bundled.

The access token stays in memory. The refresh token is stored with `expo-secure-store` and rotated through `/auth/refresh`. Conversation and message data are fetched from the API on demand and are not persisted locally. A `403` or `404` while a thread is open clears its displayed messages and returns an access-change explanation. Replies require a fresh `/reply-eligibility` result and use the API's idempotent request ID; uncertain attempts are checked by ID and never resent automatically.

## Updates and release channels

The app checks `GET /api/v1/mobile/update-policy?platform=android&channel=<channel>` before sign-in, on foreground, and when network connectivity returns. It compares `Application.nativeBuildVersion` as a numeric build code. A failed check does not create a required-update state. A forced block is shown only when the server requires an update and includes an available release at or above the minimum build with a download destination. Optional updates can be dismissed.

Expo OTA is configured with the fingerprint runtime policy and separate `preview` and `production` EAS channels. Fingerprint compatibility limits OTA updates to builds with a matching native runtime. OTA updates cannot change `Application.nativeBuildVersion` and cannot set the server's native minimum-build policy. Native dependency/configuration changes require a new signed EAS APK.

Before using EAS:

1. Run `eas init` in this directory and set `EAS_PROJECT_ID` in the build environment.
2. Set `EXPO_PUBLIC_API_BASE_URL` for the build profile. EAS profiles build internal APKs on the preview or production channel.
3. Configure and retain the Android signing credentials in EAS. Do not commit keystores or release artifacts.
4. Build a signed APK, install over a prior build with the same signing identity, and test update and rollback behavior on physical devices before enabling a required build policy.

The repository does not contain an EAS project ID, signing credentials, APK artifact, or physical Android device acceptance record. OTA and native build release gates therefore remain closed until those steps are completed.

## Verification

`pnpm verify` runs the Node built-in tests, TypeScript configuration check, Expo dependency check, and an Android JavaScript bundle export. These checks do not replace a native build, mocked-API acceptance on an emulator/device, EAS signing, APK installation, or OTA compatibility testing. Increment `android.versionCode` for each native APK release.
