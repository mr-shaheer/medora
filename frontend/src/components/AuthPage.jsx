import { useEffect, useState } from 'react';
import { Icon, Logo } from './ui.jsx';
import { useAuth } from '../auth.jsx';

export default function AuthPage({ mode, onNavigate }) {
  const { login, signup, verifyOtp, resendOtp } = useAuth();
  const pendingQuestion = sessionStorage.getItem('medora.pending');
  const [form, setForm] = useState({ name: '', email: '', password: '', api_key: '' });
  const [otpState, setOtpState] = useState(null); // { email, api_key }
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const isSignup = mode === 'signup';
  const otpReady = /^\d{6}$/.test(otp);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  useEffect(() => {
    if (!otpState || cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [otpState, cooldown]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (isSignup) {
        const pending = await signup(form);
        setOtpState({ email: pending.email, api_key: pending.api_key });
        setOtp('');
        setCooldown(60);
      } else {
        await login(form);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await verifyOtp({ email: otpState.email, otp, api_key: otpState.api_key });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (resendBusy) return;
    setError('');
    setResendBusy(true);
    try {
      await resendOtp(otpState.email);
      setCooldown(60);
    } catch (err) {
      setError(err.message);
    } finally {
      setResendBusy(false);
    }
  };

  return (
    <main className="auth">
      {otpState ? (
        <form className="auth-card" onSubmit={verify}>
          <span className="auth-logo">
            <svg width="45" height="34" viewBox="0 0 36 36" aria-hidden="true"><path d="M13 3h8v10h10v8H21v10h-8V21H3v-8h10V3Z" fill="none" stroke="var(--cyan)" strokeWidth="3.2" strokeLinejoin="round" /></svg>
            MEDORA
          </span>
          <h2>Verify your email</h2>
          <p className="auth-hint">We sent a 6-digit code to {otpState.email}. It expires in 10 minutes.</p>
          <input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*"
                 placeholder="6-digit code" value={otp}
                 onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                 required minLength={6} maxLength={6} />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="btn btn-solid btn-otp" disabled={busy || !otpReady} aria-busy={busy}>
            {busy ? 'Please wait…' : 'Verify & create account'}
          </button>
          <button type="button" className="link" disabled={cooldown > 0 || busy || resendBusy} onClick={resend}>
            {cooldown > 0 ? `Resend code (${cooldown}s)` : resendBusy ? 'Sending…' : 'Resend code'}
          </button>
          <button type="button" className="link" disabled={busy}
                  onClick={() => { setOtpState(null); setOtp(''); setError(''); }}>
            Change email
          </button>
        </form>
      ) : (
        <form className="auth-card" onSubmit={submit}>
          <span className="auth-logo">
            <svg width="45" height="34" viewBox="0 0 36 36" aria-hidden="true"><path d="M13 3h8v10h10v8H21v10h-8V21H3v-8h10V3Z" fill="none" stroke="var(--cyan)" strokeWidth="3.2" strokeLinejoin="round" /></svg>
            MEDORA
          </span>
          <h2>{isSignup ? 'Create your account' : 'Welcome back'}</h2>
          {pendingQuestion && <p className="auth-hint">Your question will run after you {isSignup ? 'register' : 'log in'}: “{pendingQuestion}”</p>}

          {isSignup && (
            <input placeholder="Full name" value={form.name} onChange={set('name')}
                   required maxLength={60} autoComplete="name" />
          )}
          <input type="email" placeholder="Email" value={form.email} onChange={set('email')}
                 required autoComplete="email" />
          <div className="pass-wrap">
            <input type={showPass ? 'text' : 'password'} placeholder={isSignup ? 'Password (min 8 characters)' : 'Password'} value={form.password}
                   onChange={set('password')} required minLength={isSignup ? 8 : undefined} maxLength={64}
                   autoComplete={isSignup ? 'new-password' : 'current-password'} />
            <button type="button" className="pass-toggle" onClick={() => setShowPass((v) => !v)} aria-label={showPass ? 'Hide password' : 'Show password'}>
              <Icon name={showPass ? 'eyeOff' : 'eye'} size={18} />
            </button>

          </div>

          {isSignup && (
            <>
              <input type="password" placeholder="Gemini API key (optional)" value={form.api_key}
                     onChange={set('api_key')} autoComplete="off" />
              <p className="auth-hint">Stored encrypted. You can add or change it later from your profile menu.</p>
            </>
          )}

          {!isSignup && (
                    <button type="button" className="link" onClick={() => onNavigate('/forgot-password')}>
                      Forgot password?
                    </button>
                  )}

          {error && <p className="auth-error" role="alert">{error}</p>}

          <button className="btn btn-solid" disabled={busy} aria-busy={busy}>
            {busy ? 'Please wait…' : isSignup ? 'Send verification code' : 'Log in'}
          </button>

          <p className="auth-switch">
            {isSignup ? 'Already have an account?' : 'New to Medora?'}{' '}
            <button type="button" className="link"
                    onClick={() => { onNavigate(isSignup ? '/login' : '/register'); setError(''); setShowPass(false); }}>
              {isSignup ? 'Log in' : 'Register'}
            </button>
          </p>
          <button type="button" className="link" onClick={() => onNavigate('/')}>Back to home</button>
        </form>
      )}
    </main>
  );
}
