import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ThemeToggle } from './theme-toggle';
import { Button } from './ui/button';
import { Card } from './ui/card';

type PublicScreenKind = 'login' | 'seed' | 'onboarding';

const CONTENT: Record<PublicScreenKind, { eyebrow: string; title: string; description: string }> = {
  login: {
    eyebrow: 'Welcome back',
    title: 'Sign in to Convox',
    description: 'The username sign-in contract is being connected in the next slice.',
  },
  seed: {
    eyebrow: 'First launch',
    title: 'Set up your Convox workspace',
    description: 'The one-time Super Admin setup will be connected to the backend setup token.',
  },
  onboarding: {
    eyebrow: 'Account setup',
    title: 'Complete your profile',
    description: 'Profile, password, and optional Facebook linking are planned for onboarding.',
  },
};

export function PublicScreen({ kind }: { kind: PublicScreenKind }) {
  const [notice, setNotice] = useState('');
  const content = CONTENT[kind];

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice('This preview does not submit credentials. Authentication will be wired to the backend in a later slice.');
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
          <div className="public-card-mark" aria-hidden="true">
            {kind === 'login' ? <span className="brand-mark">C</span> : <ShieldCheck size={22} />}
          </div>
          <p className="eyebrow">{content.eyebrow}</p>
          <h1>{content.title}</h1>
          <p className="page-description">{content.description}</p>

          {kind === 'login' ? (
            <form className="public-form" onSubmit={handleSubmit}>
              <label className="form-field">
                <span>Username</span>
                <input autoComplete="username" name="username" placeholder="Your username" required />
              </label>
              <label className="form-field">
                <span>Password</span>
                <input autoComplete="current-password" name="password" placeholder="Your password" required type="password" />
              </label>
              <Button className="public-submit" type="submit">Continue</Button>
              {notice && <p className="form-notice" role="status">{notice}</p>}
            </form>
          ) : (
            <div className="public-placeholder" role="status">
              <p>This route is part of the planned account setup flow. No credentials are collected in this preview.</p>
              <Link className="text-link" to="/login">
                <ArrowLeft aria-hidden="true" size={15} /> Back to sign in
              </Link>
            </div>
          )}
        </Card>
        <p className="public-footer">Convox Messenger workspace · local UI preview</p>
      </main>
    </div>
  );
}
