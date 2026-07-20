import { useState } from 'react';
import { FruitstormLogo } from './FruitstormLogo';
import { ApiError } from '../lib/api';

interface LoginPageProps {
  /** Empty install — show first-admin setup (Open WebUI style). */
  needsSetup: boolean;
  onLogin: (username: string, password: string) => Promise<void>;
  onSetup: (
    username: string,
    password: string,
    confirmPassword: string,
  ) => Promise<void>;
}

const MIN_PASSWORD = 8;

export function LoginPage({ needsSetup, onLogin, onSetup }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (needsSetup) {
        if (password.length < MIN_PASSWORD) {
          throw new Error(`Password must be at least ${MIN_PASSWORD} characters`);
        }
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match');
        }
        await onSetup(username.trim(), password, confirmPassword);
      } else {
        await onLogin(username.trim(), password);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : needsSetup
              ? 'Setup failed'
              : 'Login failed',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <FruitstormLogo size={64} className="brand-logo" />
          <div>
            <h1>Fruitstorm</h1>
            <p>
              {needsSetup
                ? 'Create your admin account'
                : 'Sign in to your workspace'}
            </p>
          </div>
        </div>

        {needsSetup && (
          <div className="auth-setup-banner">
            <strong>First-time setup</strong>
            <span>
              No accounts exist yet. This first user becomes the{' '}
              <strong>admin</strong>. Choose a strong password — nothing is
              pre-created for you.
            </span>
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="field">
            <span>Username</span>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              minLength={2}
              disabled={busy}
              autoFocus
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={needsSetup ? MIN_PASSWORD : 1}
              disabled={busy}
            />
            {needsSetup && (
              <small>At least {MIN_PASSWORD} characters</small>
            )}
          </label>
          {needsSetup && (
            <label className="field">
              <span>Confirm password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={MIN_PASSWORD}
                disabled={busy}
              />
            </label>
          )}

          {error && <div className="auth-error">{error}</div>}

          <button type="submit" className="primary-btn" disabled={busy}>
            {busy
              ? needsSetup
                ? 'Creating admin…'
                : 'Signing in…'
              : needsSetup
                ? 'Create admin account'
                : 'Sign in'}
          </button>
        </form>

        <p className="auth-hint">
          {needsSetup
            ? 'After setup, only admins can add more users. Optional headless install: set both ADMIN_USERNAME and ADMIN_PASSWORD (no defaults).'
            : 'Need an account? Ask your Fruitstorm admin.'}
        </p>
      </div>
    </div>
  );
}
