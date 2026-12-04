import { ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { requestPasswordRecovery } from '../lib/password-recovery-api';
import { ThemeToggle } from './theme-toggle';
import { Button } from './ui/button';
import { Card } from './ui/card';

const RESEND_DELAY_MS = 60_000;

export function PasswordRecoveryRequestScreen() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const confirmationRef = useRef<HTMLParagraphElement>(null);
  const identifierRef = useRef<HTMLInputElement>(null);

  function startCooldown(delayMs: number) {
    setCooldownUntil(Date.now() + delayMs);
    setSecondsRemaining(Math.ceil(delayMs / 1000));
  }

  useEffect(() => {
    if (!cooldownUntil) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setSecondsRemaining(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  useEffect(() => {
    if (accepted) confirmationRef.current?.focus();
    else identifierRef.current?.focus();
  }, [accepted]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = identifier.trim();
    if (!value || submitting || Date.now() < cooldownUntil) return;
    setError('');
    setSubmitting(true);
    try {
      await requestPasswordRecovery({ identifier: value });
      setAccepted(true);
      startCooldown(RESEND_DELAY_MS);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 429) {
        startCooldown(Math.max(1000, caught.retryAfterMs ?? RESEND_DELAY_MS));
        setError('Too many requests. Wait for the countdown before trying again.');
      } else {
        setError('We couldn’t submit your request. Check your connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="public-layout">
      <header className="public-topbar">
        <Link className="brand brand--public" to="/login" aria-label="Convox sign in">
          <span className="brand-mark" aria-hidden="true" />
          <span>convo<span className="brand-accent">x</span></span>
        </Link>
        <ThemeToggle />
      </header>
      <main className="public-main" id="main-content" tabIndex={-1}>
        <Card className="public-card">
          <div className="public-card-mark" aria-hidden="true"><ShieldCheck size={22} /></div>
          <p className="eyebrow">Account access</p>
          <h1>Reset your password</h1>
          <p className="page-description">Enter the username or email you use to sign in to Convox.</p>
          <form className="public-form" onSubmit={handleSubmit}>
            {accepted ? (
              <>
                <p className="form-notice" tabIndex={-1} ref={confirmationRef}>
                  If an active account matches and a reset can be sent, you’ll receive a link. Check your spam folder and contact your Convox administrator if it doesn’t arrive.
                </p>
                <Button type="button" variant="outline" onClick={() => {
                  setIdentifier('');
                  setError('');
                  setAccepted(false);
                }}>Use a different username or email</Button>
              </>
            ) : (
              <label className="form-field" htmlFor="recovery-identifier">
                <span>Username or email</span>
                <input
                  autoComplete="username"
                  id="recovery-identifier"
                  maxLength={320}
                  name="identifier"
                  onChange={(event) => setIdentifier(event.target.value)}
                  placeholder="Your username or email"
                  ref={identifierRef}
                  required
                  value={identifier}
                />
              </label>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <Button className="public-submit" disabled={submitting || secondsRemaining > 0} type="submit">
              {submitting ? 'Sending…' : secondsRemaining > 0 ? `Try again in ${secondsRemaining}s` : accepted ? 'Resend reset link' : 'Send reset link'}
            </Button>
            <p className="public-footer"><Link to="/login">Back to sign in</Link></p>
          </form>
        </Card>
      </main>
    </div>
  );
}
