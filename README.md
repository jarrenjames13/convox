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

Vite proxies `/api` and `/socket.io` to the backend at `http://localhost:4000` by default. Override the local proxy target with `CONVOX_DEV_API_ORIGIN`; the browser API base is `VITE_API_BASE_URL` and defaults to `/api/v1`. These are public URLs only. Never put access tokens, Meta credentials, or app secrets in Vite variables.

The current `/inbox` and report screens are labeled UI previews backed by synthetic fixtures that match the response models in `../convox_be/docs/api/openapi.json`. The development-only role selector previews role-based navigation; it is not authentication or an authorization boundary. Access tokens are held in memory by the API client, and the backend remains authoritative for all access checks.

First-launch setup checks `/seed/status` before showing the username and setup-token form. The generated password appears only in a temporary credentials dialog. `/login` accepts a username or email and routes accounts with `mustChangePassword` to the required profile and password form at `/onboarding`. Auth tokens and password values are not written to browser storage. Facebook sign-in and account linking use the backend OAuth callback; the frontend exchanges a short-lived, one-time ticket and never receives a Meta access token.
