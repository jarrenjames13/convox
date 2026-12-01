import { ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { requestPasswordRecovery } from '../lib/password-recovery-api';
import { ThemeToggle } from './theme-toggle';
import { Button } from './ui/button';
import { Card } from './ui/card';

function messageFor(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : 'We could not process the request. Try again in a moment.';
}

export function PasswordRecoveryRequestScreen() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [accepted, setAccepted] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await requestPasswordRecovery({
        identifier: String(data.get('identifier') ?? '').trim(),
      });
      setAccepted(true);
      form.reset();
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
          <span className="brand-mark" aria-hidden="true">C</span>
          <span>convox</span>
        </Link>
        <ThemeToggle />
      </header>
      <main className="public-main" id="main-content" tabIndex={-1}>
        <Card className="public-card">
          <div className="public-card-mark" aria-hidden="true"><ShieldCheck size={22} /></div>
          <p className="eyebrow">Account access</p>
          <h1>Reset your password</h1>
          <p className="page-description">Enter your Convox username or account email. If it matches an active account, we’ll send a one-time reset link.</p>
          {accepted ? (
            <div role="status">
              <p className="form-notice">If an active account matches those details, password reset instructions will be sent.</p>
              <p className="public-footer"><Link to="/login">Back to sign in</Link></p>
            </div>
          ) : (
            <form className="public-form" onSubmit={handleSubmit}>
              <label className="form-field" htmlFor="recovery-identifier">
                <span>Username or email</span>
                <input
                  autoComplete="username"
                  id="recovery-identifier"
                  maxLength={320}
                  name="identifier"
                  placeholder="Your username or email"
                  required
                />
              </label>
              {error && <p className="form-error" role="alert">{error}</p>}
              <Button className="public-submit" disabled={submitting} type="submit">
                {submitting ? 'Sending…' : 'Send reset link'}
              </Button>
              <p className="public-footer"><Link to="/login">Back to sign in</Link></p>
            </form>
          )}
        </Card>
      </main>
    </div>
  );
}
