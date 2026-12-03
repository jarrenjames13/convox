import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ApiError,
  completeOnboarding,
  createFirstSuperAdmin,
  getSeedStatus,
  signIn,
} from "../lib/api";
import { useFacebookAuthFlow } from "../lib/facebook-auth";
import { useDemoSession } from "../lib/session-context";
import type { FirstSuperAdminCredentialsResponseDto } from "../types/api";
import { TemporaryCredentialsDialog } from "./temporary-credentials-dialog";
import { ThemeToggle } from "./theme-toggle";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

type PublicScreenKind = "login" | "seed" | "onboarding";

const PASSWORD_POLICY_TEXT =
  "Use at least 10 characters, including an uppercase letter, a lowercase letter, a number, and a special character.";

function PublicLayout({ children, headerInert = false, homeLink = false }: { children: ReactNode; headerInert?: boolean; homeLink?: boolean }) {
  return (
    <div className="public-layout">
      <header
        aria-hidden={headerInert ? true : undefined}
        className="public-topbar"
        inert={headerInert || undefined}
      >
        <Link className="brand brand--public" to={homeLink ? "/" : "/login"} aria-label={homeLink ? "Convox home" : "Convox sign in"}>
          <span className="brand-mark" aria-hidden="true" />
          <span>convo<span className="brand-accent">x</span></span>
        </Link>
        <ThemeToggle />
      </header>
      <main className="public-main" id="main-content" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

function ScreenCard({
  eyebrow,
  title,
  description,
  children,
  dialog = false,
  blocked = false,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  dialog?: boolean;
  blocked?: boolean;
}) {
  return (
    <Card
      aria-describedby="public-screen-description"
      aria-hidden={blocked ? true : undefined}
      aria-labelledby="public-screen-title"
      aria-modal={dialog ? true : undefined}
      className="public-card"
      id={dialog ? "onboarding-required-dialog" : undefined}
      inert={blocked || undefined}
      role={dialog ? "dialog" : undefined}
    >
      <div className="public-card-mark" aria-hidden="true">
        <ShieldCheck size={22} />
      </div>
      <p className="eyebrow">{eyebrow}</p>
      <h1 id="public-screen-title">{title}</h1>
      <p className="page-description" id="public-screen-description">{description}</p>
      {children}
    </Card>
  );
}

function describeError(error: unknown, fallback: string) {
  if (error instanceof ApiError) return error.message;
  return fallback;
}

function LoginScreen() {
  const navigate = useNavigate();
  const { startSession } = useDemoSession();
  const facebook = useFacebookAuthFlow();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [lockedIdentifier, setLockedIdentifier] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [lockUntil, setLockUntil] = useState<number | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const locked = secondsRemaining > 0 && identifier.trim().toLowerCase() === lockedIdentifier;

  useEffect(() => {
    if (lockUntil === null) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((lockUntil - Date.now()) / 1000));
      setSecondsRemaining(remaining);
      if (remaining === 0) setLockUntil(null);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockUntil]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || locked || facebook.pendingIntent !== null) return;
    setError("");
    setSubmitting(true);
    const data = new FormData(event.currentTarget);
    const submittedIdentifier = String(data.get("identifier") ?? "").trim();

    try {
      const session = await signIn({
        identifier: submittedIdentifier,
        password: String(data.get("password") ?? ""),
      });
      startSession(session);
      navigate(session.user.mustChangePassword ? "/onboarding" : "/inbox", {
        replace: true,
      });
    } catch (caught) {
      const retryAfter = caught instanceof ApiError && caught.code === "LOGIN_LOCKED"
        ? caught.details?.retryAfterSeconds : undefined;
      if (typeof retryAfter === "number" && Number.isFinite(retryAfter) && retryAfter > 0) {
        const seconds = Math.ceil(retryAfter);
        setLockedIdentifier(submittedIdentifier.toLowerCase());
        setSecondsRemaining(seconds);
        setLockUntil(Date.now() + seconds * 1000);
      } else {
        setError(describeError(caught, "Sign-in failed. Check your username and password and try again."));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicLayout homeLink>
      <ScreenCard
        description="Use your Convox username or the email on your account."
        eyebrow="Welcome back"
        title="Sign in to Convox"
      >
        <form className="public-form" onSubmit={handleSubmit}>
          <label className="form-field" htmlFor="login-identifier">
            <span>Username or email</span>
            <input
              autoComplete="username"
              id="login-identifier"
              name="identifier"
              onChange={(event) => setIdentifier(event.target.value)}
              value={identifier}
              placeholder="Your username or email"
              required
            />
          </label>
          <div className="form-field">
            <label htmlFor="login-password">Password</label>
            <div className="login-password-field">
              <input
                autoComplete="current-password"
                id="login-password"
                name="password"
                placeholder="Your password"
                required
                type={passwordVisible ? "text" : "password"}
              />
              <Button
                aria-controls="login-password"
                aria-label={passwordVisible ? "Hide password" : "Show password"}
                className="login-password-toggle"
                onClick={() => setPasswordVisible((visible) => !visible)}
                size="icon"
                variant="ghost"
              >
                {passwordVisible ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
              </Button>
            </div>
          </div>
          <p className="public-footer"><Link to="/forgot-password">Forgot password?</Link></p>
          {error && <p className="form-error" role="alert">{error}</p>}
          {locked && (
            <p className="form-error">
              <span role="alert">Too many sign-in attempts.</span>{" "}
              Try again in {Math.floor(secondsRemaining / 60)}:{String(secondsRemaining % 60).padStart(2, "0")}.
            </p>
          )}
          <Button
            className="public-submit"
            disabled={submitting || locked || facebook.pendingIntent !== null}
            type="submit"
          >
            {submitting ? "Signing in…" : "Continue"}
          </Button>
        </form>
        <div className="facebook-auth-actions">
          <p className="auth-separator">or</p>
          {facebook.error && <p className="form-error" role="alert">{facebook.error}</p>}
          <Button
            className="facebook-auth-button"
            disabled={facebook.pendingIntent !== null}
            onClick={() => void facebook.startLogin()}
            type="button"
            variant="outline"
          >
            {facebook.pendingIntent === "login" ? "Connecting to Facebook…" : "Continue with Facebook"}
          </Button>
        </div>
        <p className="public-footer">Need an account? A workspace administrator can create one for you.</p>
      </ScreenCard>
    </PublicLayout>
  );
}

function SeedScreen() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [credentials, setCredentials] = useState<FirstSuperAdminCredentialsResponseDto | null>(null);
  const status = useQuery({
    queryKey: ["seed-status"],
    queryFn: getSeedStatus,
    retry: false,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const closeCredentials = useCallback(() => {
    setCredentials(null);
    navigate("/login", { replace: true });
  }, [navigate]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    const form = event.currentTarget;
    const data = new FormData(form);

    try {
      const result = await createFirstSuperAdmin({
        username: String(data.get("username") ?? "").trim(),
        setupToken: String(data.get("setupToken") ?? ""),
      });
      form.reset();
      setCredentials(result);
    } catch (caught) {
      const latest = await status.refetch();
      if (latest.data?.open === false) {
        navigate("/login", { replace: true });
        return;
      }
      setError(describeError(caught, "Setup could not be completed. Check the username and setup token, then try again."));
    } finally {
      setSubmitting(false);
    }
  }

  if (status.data?.open === false && !credentials) {
    return <Navigate to="/login" replace />;
  }

  if (status.isPending) {
    return (
      <PublicLayout>
        <Card className="public-card status-card" role="status">
          <p className="eyebrow">First launch</p>
          <h1>Checking workspace setup</h1>
          <p className="page-description">Checking whether Super Admin setup is open.</p>
        </Card>
      </PublicLayout>
    );
  }

  if (status.isError || !status.data?.open) {
    return (
      <PublicLayout>
        <Card className="public-card status-card">
          <p className="eyebrow">First launch</p>
          <h1>Setup status unavailable</h1>
          <p className="page-description" role="alert">
            {describeError(status.error, "The setup status could not be checked. Retry before entering a setup token.")}
          </p>
          <div className="status-card-actions">
            <Button onClick={() => void status.refetch()} variant="outline">Retry</Button>
            <Link className="text-link" to="/login">Go to sign in</Link>
          </div>
        </Card>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout headerInert={Boolean(credentials)}>
      <ScreenCard
        blocked={Boolean(credentials)}
        description="Create the first Super Admin account for this Convox workspace."
        eyebrow="First launch"
        title="Set up your workspace"
      >
        <form className="public-form" onSubmit={handleSubmit}>
          <label className="form-field" htmlFor="seed-username">
            <span>Username</span>
            <input
              autoComplete="username"
              id="seed-username"
              maxLength={64}
              name="username"
              placeholder="Choose a username"
              required
            />
          </label>
          <label className="form-field" htmlFor="seed-token">
            <span>Setup token</span>
            <input
              autoComplete="off"
              id="seed-token"
              name="setupToken"
              placeholder="Enter the configured setup token"
              required
              type="password"
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <Button className="public-submit" disabled={submitting} type="submit">
            {submitting ? "Creating account…" : "Create Super Admin"}
          </Button>
        </form>
        <p className="public-footer">The server generates your temporary password and shows it once.</p>
      </ScreenCard>
      {credentials && (
        <TemporaryCredentialsDialog
          credentials={credentials}
          description="The initial password appears only in this dialog. Copy and store it before continuing."
          dismissLabel="Continue to sign in"
          eyebrow="Super Admin created"
          onClose={closeCredentials}
          passwordLabel="Initial password"
          title="Save your sign-in details"
        />
      )}
    </PublicLayout>
  );
}

const PASSWORD_RULES = [
  { label: "At least 10 characters", test: (value: string) => value.length >= 10 },
  { label: "An uppercase letter", test: (value: string) => /[A-Z]/.test(value) },
  { label: "A lowercase letter", test: (value: string) => /[a-z]/.test(value) },
  { label: "A number", test: (value: string) => /[0-9]/.test(value) },
  { label: "A special character", test: (value: string) => /[^A-Za-z0-9]/.test(value) },
];

function OnboardingScreen() {
  const navigate = useNavigate();
  const { signOut, startSession } = useDemoSession();
  const facebook = useFacebookAuthFlow();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = document.getElementById("onboarding-required-dialog");
    const focusable = () =>
      Array.from(dialog?.querySelectorAll<HTMLElement>("input:not([disabled]), button:not([disabled]), a[href]") ?? []);
    focusable()[0]?.focus();

    function handleTab(event: KeyboardEvent) {
      if (event.key !== "Tab") return;
      const controls = focusable();
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleTab);
    return () => document.removeEventListener("keydown", handleTab);
  }, []);

  async function handleSignOut() {
    try {
      await signOut();
    } catch {
      // The local session is cleared even if the revocation request fails.
    }
    navigate("/login", { replace: true });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (facebook.pendingIntent !== null) return;
    setError("");
    const invalidRule = PASSWORD_RULES.find((rule) => !rule.test(newPassword));
    if (invalidRule) {
      setError(PASSWORD_POLICY_TEXT);
      return;
    }
    if (newPassword === String(new FormData(event.currentTarget).get("currentPassword") ?? "")) {
      setError("Choose a new password that is different from your current password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    const form = event.currentTarget;
    const data = new FormData(form);
    setSubmitting(true);
    try {
      const session = await completeOnboarding({
        firstName: String(data.get("firstName") ?? "").trim(),
        lastName: String(data.get("lastName") ?? "").trim(),
        preferredName: String(data.get("preferredName") ?? "").trim() || undefined,
        email: String(data.get("email") ?? "").trim(),
        currentPassword: String(data.get("currentPassword") ?? ""),
        newPassword,
        confirmPassword,
      });
      startSession(session);
      form.reset();
      setNewPassword("");
      setConfirmPassword("");
      navigate("/inbox", { replace: true });
    } catch (caught) {
      setError(describeError(caught, "Onboarding could not be completed. Check your details and try again."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicLayout>
      <ScreenCard
        description="Complete your profile and replace the temporary password before using the inbox."
        dialog
        eyebrow="Required first sign-in"
        title="Complete your profile"
      >
        <div className="onboarding-lock-note" role="status">
          Your account has limited access until you finish this step.
        </div>
        <form className="public-form onboarding-form" onSubmit={handleSubmit}>
          <label className="form-field" htmlFor="onboarding-first-name">
            <span>First name</span>
            <input
              autoComplete="given-name"
              id="onboarding-first-name"
              maxLength={80}
              name="firstName"
              placeholder="First name"
              required
            />
          </label>
          <label className="form-field" htmlFor="onboarding-last-name">
            <span>Last name</span>
            <input
              autoComplete="family-name"
              id="onboarding-last-name"
              maxLength={80}
              name="lastName"
              placeholder="Last name"
              required
            />
          </label>
          <label className="form-field" htmlFor="onboarding-preferred-name">
            <span>Preferred name <span className="optional-label">Optional</span></span>
            <input
              autoComplete="nickname"
              id="onboarding-preferred-name"
              maxLength={80}
              name="preferredName"
              placeholder="What should we call you?"
            />
          </label>
          <label className="form-field" htmlFor="onboarding-email">
            <span>Email</span>
            <input
              autoComplete="email"
              id="onboarding-email"
              maxLength={320}
              name="email"
              placeholder="you@example.com"
              required
              type="email"
            />
          </label>
          <label className="form-field" htmlFor="onboarding-current-password">
            <span>Current password</span>
            <input
              autoComplete="current-password"
              id="onboarding-current-password"
              name="currentPassword"
              placeholder="Your temporary password"
              required
              type="password"
            />
          </label>
          <label className="form-field" htmlFor="onboarding-new-password">
            <span>New password</span>
            <input
              autoComplete="new-password"
              aria-describedby="password-policy-copy"
              id="onboarding-new-password"
              name="newPassword"
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="Create a new password"
              required
              type="password"
              value={newPassword}
            />
          </label>
          <div className="password-policy">
            <p id="password-policy-copy">{PASSWORD_POLICY_TEXT}</p>
            <ul aria-label="Password requirements" aria-live="polite">
              {PASSWORD_RULES.map((rule) => {
                const valid = rule.test(newPassword);
                return (
                  <li className={valid ? "is-valid" : ""} key={rule.label}>
                    <span aria-hidden="true">{valid ? "✓" : "○"}</span>
                    {rule.label}
                  </li>
                );
              })}
            </ul>
          </div>
          <label className="form-field" htmlFor="onboarding-confirm-password">
            <span>Confirm new password</span>
            <input
              autoComplete="new-password"
              id="onboarding-confirm-password"
              name="confirmPassword"
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Type the new password again"
              required
              type="password"
              value={confirmPassword}
            />
          </label>
          {confirmPassword && confirmPassword !== newPassword && (
            <p className="field-error" role="status">Passwords do not match yet.</p>
          )}
          <div className="optional-linking-note">
            <p>Facebook linking is optional. Link now or finish it later in account settings.</p>
            {facebook.error && <p className="form-error" role="alert">{facebook.error}</p>}
            {facebook.notice && <p className="form-notice" role="status">{facebook.notice}</p>}
            <Button
              disabled={facebook.pendingIntent !== null}
              onClick={() => void facebook.startLink()}
              type="button"
              variant="outline"
            >
              {facebook.pendingIntent === "link" ? "Connecting to Facebook…" : "Link Facebook account"}
            </Button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <Button
            className="public-submit"
            disabled={submitting || facebook.pendingIntent !== null}
            type="submit"
          >
            {submitting ? "Saving profile…" : "Save profile and continue"}
          </Button>
          <Button
            className="sign-out-button"
            disabled={submitting || facebook.pendingIntent !== null}
            onClick={() => void handleSignOut()}
            variant="ghost"
          >
            Sign out
          </Button>
        </form>
      </ScreenCard>
    </PublicLayout>
  );
}

export function PublicScreen({ kind }: { kind: PublicScreenKind }) {
  switch (kind) {
    case "seed":
      return <SeedScreen />;
    case "onboarding":
      return <OnboardingScreen />;
    default:
      return <LoginScreen />;
  }
}
