import { ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { resetPassword } from '../lib/password-recovery-api';
import { ThemeToggle } from './theme-toggle';
import { Button } from './ui/button';
import { Card } from './ui/card';

const PASSWORD_POLICY =
  'Use at least 10 characters, including an uppercase letter, a lowercase letter, a number, and a special character.';

function messageFor(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : 'We could not reset your password. Request a new link and try again.';
}

export function PasswordResetScreen() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) {
      setError('This recovery link is missing or invalid. Request a new link.');
      return;
    }
    setError('');
    setSubmitting(true);
    const data = new FormData(event.currentTarget);
    try {
      await resetPassword({
        token,
        newPassword: String(data.get('newPassword') ?? ''),
        confirmNewPassword: String(data.get('confirmNewPassword') ?? ''),
      });
      setComplete(true);
    } catch (caught) {
      setError(messageFor(caught));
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
          <h1>Choose a new password</h1>
          {complete ? (
            <div role="status">
              <p className="form-notice">Your password has been reset. Sign in with the new password.</p>
              <p className="public-footer"><Link to="/login">Back to sign in</Link></p>
            </div>
          ) : !token ? (
            <div>
              <p className="form-error" role="alert">This recovery link is missing or invalid. Request a new link.</p>
              <p className="public-footer"><Link to="/forgot-password">Request another reset link</Link></p>
            </div>
          ) : (
            <form className="public-form" onSubmit={handleSubmit}>
              <label className="form-field" htmlFor="reset-new-password">
                <span>New password</span>
                <input
                  autoComplete="new-password"
                  id="reset-new-password"
                  maxLength={128}
                  minLength={10}
                  name="newPassword"
                  required
                  type="password"
                />
              </label>
              <p className="password-policy"><span>{PASSWORD_POLICY}</span></p>
              <label className="form-field" htmlFor="reset-confirm-password">
                <span>Confirm new password</span>
                <input
                  autoComplete="new-password"
                  id="reset-confirm-password"
                  maxLength={128}
                  minLength={10}
                  name="confirmNewPassword"
                  required
                  type="password"
                />
              </label>
              {error && <p className="form-error" role="alert">{error}</p>}
              <Button className="public-submit" disabled={submitting} type="submit">
                {submitting ? 'Saving…' : 'Reset password'}
              </Button>
              <p className="public-footer"><Link to="/forgot-password">Request a new reset link</Link></p>
              <p className="public-footer"><Link to="/login">Back to sign in</Link></p>
            </form>
          )}
        </Card>
      </main>
    </div>
  );
}
