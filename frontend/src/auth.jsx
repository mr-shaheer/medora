import { createContext, useContext, useEffect, useState } from 'react';
import { addKey } from './keys.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

const DEMO = import.meta.env.VITE_USE_DEMO === 'true';

async function call(path, body, method = 'POST') {
  const res = await fetch(`/api/auth/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.detail === 'string' ? data.detail : 'Incorrect Details!');
  }
  return data;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(DEMO ? { name: 'Demo User', email: 'demo@medora.app' } : undefined);

  useEffect(() => {
    if (DEMO) return;
    call('me', null, 'GET').then(setUser).catch(() => setUser(null));
  }, []);

  const signup = async ({ api_key, ...account }) => {
    const pending = await call('signup', account);
    return { ...pending, api_key: api_key?.trim() || '' };
  };
  const verifyOtp = async ({ email, otp, api_key }) => {
    const created = await call('verify-otp', { email, otp });
    if (api_key) {
      try { await addKey('Gemini', api_key); } catch { /* optional: they can add it later in API keys */ }
    }
    setUser(created);
  };
  const resendOtp = (email) => call('resend-otp', { email });
  const login = async ({ email, password }) => setUser(await call('login', { email, password }));
  const logout = async () => { await call('logout').catch(() => {}); setUser(null); };

  return <AuthContext.Provider value={{ user, signup, verifyOtp, resendOtp, login, logout }}>{children}</AuthContext.Provider>;
}