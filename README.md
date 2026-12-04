# Convox web frontend

This is the local checkout for the Convox web application described in the workspace [Messenger round-robin plan](../docs/plans/facebook-messenger-round-robin.md).

The configured upstream repository exists but is empty (no branches or commits) as of the checkout setup. The frontend will be bootstrapped here as a React and TypeScript application. Keep browser configuration public-only; access tokens belong in memory and Meta Page credentials stay in the backend.

Run frontend package commands from this directory. The project setup and available scripts will be documented here as the application is implemented.

## Local development

The web app uses React, TypeScript, Vite, React Router, TanStack Query and Table, Zustand, Socket.IO, Sonner, Recharts, and local shared UI primitives styled with the Convox palette.

```bash
pnpm install
pnpm dev
pnpm typecheck
pnpm lint
pnpm build
```

Vite proxies `/api` and `/socket.io` to the backend at `http://localhost:4000` by default. Override the local proxy target with `CONVOX_DEV_API_ORIGIN`; the browser API base is `VITE_API_BASE_URL` and defaults to `/api/v1`. An absolute `VITE_API_BASE_URL` also sets the Socket.IO origin, using the same hostname with the `/realtime` namespace and `/socket.io` transport path. Allow the deployed frontend origin in the backend’s `CORS_ORIGINS` and make sure the backend supports WebSocket upgrades. These are public URLs only. Never put access tokens, Meta credentials, or app secrets in Vite variables.

The homepage links to sign-in and the optional Inbox preview. The preview uses synthetic Inbox fixtures and a role selector. Signed-in screens use the backend API. The API client keeps access tokens in memory and rotates the session using its tab-scoped refresh token. The backend remains authoritative for access checks.

First-launch setup checks `/seed/status` before showing the username and setup-token form. The generated password appears only in a temporary credentials dialog. `/login` accepts a username or email and routes accounts with `mustChangePassword` to the required profile and password form at `/onboarding`. Auth tokens and password values are not written to browser storage. Facebook sign-in and account linking use the backend OAuth callback; the frontend exchanges a short-lived, one-time ticket and never receives a Meta access token.

## Browser acceptance

Run `pnpm test:e2e:browser` from this checkout. Playwright starts the local Vite server and uses synthetic API responses. The suite covers sign-in and refresh-token restoration, assigned inbox filters and Page selection, history paging, a single displayed reply, resolve, supervisor transfer and former-agent access loss, server-derived reply-window blocking, matching expand/collapse sidebar hints and shortcut, mobile navigation with Escape-to-close and focus return, and loading, empty, and retryable error states. No backend or Meta credentials are needed for these browser tests. Install Chromium with `pnpm exec playwright install chromium` if a Playwright browser is not already available; `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` may point at a system Chromium for local checks.

For the real PostgreSQL-backed reply acceptance, start the isolated backend fixture as described in the backend README, then run `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium pnpm test:e2e:postgres`. This dedicated case uses the actual local API session and stored thread with no API route mocks; the fixture replaces Meta sends in memory and removes its synthetic data when stopped.
