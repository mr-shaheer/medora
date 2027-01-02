import { useState } from 'react';

export default function PasswordPage({ mode, onNavigate }) {
  const isReset = mode === 'reset';
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
    try {
      const res = await fetch(`/api/auth/${isReset ? 'reset-password' : 'forgot-password'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isReset ? { token, password: value } : { email: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Please check your details.');
      setMessage(isReset
        ? 'Password updated. You can now log in.'
        : 'If that email has an account, a reset link is on its way. Check spam too.');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <main className="auth">
      <form className="auth-card" onSubmit={submit}>
        <h2>{isReset ? 'Set a new password' : 'Forgot password'}</h2>
        <input type={isReset ? 'password' : 'email'} value={value} onChange={(e) => setValue(e.target.value)}
               placeholder={isReset ? 'New password (min 8 characters)' : 'Email'}
               required minLength={isReset ? 8 : undefined} maxLength={isReset ? 64 : undefined}
               autoComplete={isReset ? 'new-password' : 'email'} />
        {message && <p className="auth-hint" role="status">{message}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="btn btn-solid" disabled={busy}>
          {busy ? 'Please wait…' : isReset ? 'Update password' : 'Send reset link'}
        </button>
        <button type="button" className="link" onClick={() => onNavigate('/login')}>Back to log in</button>
      </form>
    </main>
  );
}