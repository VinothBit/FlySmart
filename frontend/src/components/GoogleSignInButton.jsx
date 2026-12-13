import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

const GSI_SRC = 'https://accounts.google.com/gsi/client';

function loadGoogleScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.google?.accounts?.id) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GSI_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google script')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = GSI_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google script'));
    document.head.appendChild(script);
  });
}

export default function GoogleSignInButton({ mode = 'login', redirectTo = '/dashboard' }) {
  const { loginWithGoogle } = useAuth();
  const { theme } = useTheme();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const btnContainerRef = useRef(null);
  const [clientId, setClientId] = useState(import.meta.env.VITE_GOOGLE_CLIENT_ID || '');
  const [checkedConfig, setCheckedConfig] = useState(Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (clientId) return;
    let active = true;
    authApi
      .getGoogleConfig()
      .then((res) => {
        if (active && res?.client_id) {
          setClientId(res.client_id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCheckedConfig(true);
      });
    return () => {
      active = false;
    };
  }, [clientId]);

  useEffect(() => {
    if (!clientId || !btnContainerRef.current) return;
    let cancelled = false;

    loadGoogleScript()
      .then(() => {
        if (cancelled || !window.google?.accounts?.id || !btnContainerRef.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response) => {
            if (!response?.credential) return;
            setBusy(true);
            try {
              const res = await loginWithGoogle(response.credential);
              addToast(`Welcome, ${res.user.name}!`, 'success');
              navigate(res.user.role === 'admin' && redirectTo === '/dashboard' ? '/admin' : redirectTo, {
                replace: true,
              });
            } catch (err) {
              addToast(err.response?.data?.error || 'Google sign-in failed.', 'error');
            } finally {
              setBusy(false);
            }
          },
        });
        btnContainerRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(btnContainerRef.current, {
          type: 'standard',
          theme: theme === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          text: mode === 'register' ? 'signup_with' : 'continue_with',
          shape: 'pill',
          width: Math.min(360, btnContainerRef.current.offsetWidth || 340),
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [clientId, theme, mode, redirectTo, loginWithGoogle, addToast, navigate]);

  if (!checkedConfig) {
    return null;
  }

  if (!clientId) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-4 py-3 text-center text-xs text-slate-500 dark:border-navy-700 dark:bg-navy-900/50 dark:text-slate-400">
        Google Sign-In is ready — add <code className="font-mono font-semibold">GOOGLE_CLIENT_ID</code> in Render /{' '}
        <code className="font-mono">.env</code> to enable the Google button.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        ref={btnContainerRef}
        className={`flex min-h-[44px] w-full items-center justify-center ${busy ? 'pointer-events-none opacity-60' : ''}`}
      />
      {busy && <p className="text-center text-xs text-slate-500">Signing in with Google...</p>}
    </div>
  );
}
