import React, { useEffect, useState } from 'react';
import Landing from './components/Landing.jsx';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import AuthPage from './components/AuthPage.jsx';
import ThemeToggle from './components/ThemeToggle.jsx';
import { AuthProvider, useAuth } from './auth.jsx';
import { ThemeProvider } from './theme.jsx';
import PasswordPage from './components/PasswordPage.jsx';
import './styles.css';

function Root() {
  const { user } = useAuth();
  const [path, setPath] = useState(window.location.pathname);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Signed-in users always work from "/".
  useEffect(() => {
    if (user && path !== '/' && path !== '/reset-password') {
      window.history.replaceState(null, '', '/');
      setPath('/');
    }
  }, [user, path]);

  const navigate = (to) => {
    if (to === '/') sessionStorage.removeItem('medora.pending');
    window.history.pushState(null, '', to);
    setPath(to);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  // Keep the visitor's question so it runs as soon as they have an account.
  const ask = (q) => {
    sessionStorage.setItem('medora.pending', q);
    navigate('/register');
  };

  if (user === undefined) return null;   // still checking the cookie
  const isAuth = path === '/login' || path === '/register';
  return (
    <>
      {path === '/reset-password'
        ? <PasswordPage key="reset" mode="reset" onNavigate={navigate} />
        : user
          ? <App />
          : path === '/forgot-password'
            ? <PasswordPage key="forgot" mode="forgot" onNavigate={navigate} />
            : isAuth
              ? <AuthPage mode={path === '/register' ? 'signup' : 'login'} onNavigate={navigate} />
              : <Landing onNavigate={navigate} onAsk={ask} />}
      <div className="theme-dock">
        <ThemeToggle size="sm" />
      </div>
    </>
  );
}

createRoot(document.getElementById('root')).render(
  <ThemeProvider><AuthProvider><Root /></AuthProvider></ThemeProvider>
);
