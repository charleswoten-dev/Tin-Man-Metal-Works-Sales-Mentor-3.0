import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { apiPostSafe } from '../lib/api.js';
import TinManIcon from '../components/TinManIcon.jsx';
import './Auth.css';
import './Register.css';

// Free 2-week pass for members of the CNC Plasma Shop Owners Facebook group
// (Charlie, Dec 22 2026). One screen: email + the group code + a password.
// The server checks the code, creates the account and sets the end date.
export default function GroupPass() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [endsOn, setEndsOn] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const value = email.trim().toLowerCase();
    if (!value) return setError('Please enter your email.');
    if (!code.trim()) return setError('Please enter the group code from the Facebook group.');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (password !== confirm) return setError('Passwords don’t match.');
    setBusy(true);
    try {
      const { status, data } = await apiPostSafe('/register/group-pass', {
        email: value,
        code: code.trim(),
        password,
      });
      if (status === 429) return setError('Too many attempts. Please wait a little while and try again.');
      if (!data?.ok) return setError(data?.error || 'Something went wrong. Please try again in a moment.');
      setEndsOn(
        new Date(data.expiresAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
      );
      setTimeout(async () => {
        try {
          await signIn(value, password);
        } catch {
          /* They can sign in from the sign-in page if this hiccups. */
        }
      }, 2500);
    } catch {
      setError('Something went wrong. Please try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-card reg-card">
        <div className="auth-brand">
          <TinManIcon size={64} className="auth-logo" />
          <h1 className="auth-title">Tin Man Metal Works</h1>
          <p className="auth-subtitle">Sales Mentor 3.0</p>
        </div>

        {endsOn ? (
          <div className="reg-success">
            <div className="reg-success-glow">
              <TinManIcon size={84} />
            </div>
            <h2 className="reg-heading reg-success-title">You&apos;re In!</h2>
            <p className="reg-sub">Your free pass runs until {endsOn}. Setting up your workspace…</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <h2 className="reg-heading">Free 2-Week Pass</h2>
            <p className="reg-sub">
              For members of the CNC Plasma Shop Owners Facebook group. Enter your email, the group code from the
              group post, and make a password.
            </p>
            <label className="auth-label" htmlFor="gp-email">Email</label>
            <input
              id="gp-email"
              className="auth-input reg-input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoFocus
            />
            <label className="auth-label" htmlFor="gp-code">Group Code</label>
            <input
              id="gp-code"
              className="auth-input reg-input reg-key-input"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="From the group post"
              maxLength={40}
            />
            <label className="auth-label" htmlFor="gp-pw">Password</label>
            <input
              id="gp-pw"
              className="auth-input reg-input"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
            <label className="auth-label" htmlFor="gp-pw2">Confirm Password</label>
            <input
              id="gp-pw2"
              className="auth-input reg-input"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Re-enter your password"
            />
            {error && <div className="auth-error">{error}</div>}
            <button className="auth-submit" type="submit" disabled={busy}>
              {busy ? 'Setting up your pass…' : 'Start My Free 2 Weeks'}
            </button>
            <p className="auth-switch">
              Already have an account?{' '}
              <Link className="auth-link" to="/signin">Sign in</Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
