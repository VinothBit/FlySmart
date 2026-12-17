import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Mail } from 'lucide-react';
import GoogleSignInButton from '../components/GoogleSignInButton';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function LoginPage() {
  const { login } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await login({ email, password });
      addToast(`Welcome back, ${res.user.name}!`, 'success');
      navigate(res.user.role === 'admin' && redirectTo === '/dashboard' ? '/admin' : redirectTo, {
        replace: true,
      });
    } catch (err) {
      addToast(err.response?.data?.error || 'Invalid email or password.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-140px)] items-center justify-center px-4 py-12">
      <div className="glass-card w-full max-w-md rounded-2xl p-8">
        <div className="text-center">
          <img
            src="/flysmart-logo.png"
            alt="FlySmart logo"
            className="mx-auto h-12 w-12 rounded-2xl object-cover shadow-md"
          />
          <h1 className="mt-4 font-display text-2xl font-extrabold text-navy-900 dark:text-white">
            Sign in to FlySmart
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Access your tracked routes and live price alerts
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input-field pl-9"
                required
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="input-field pl-9"
                required
              />
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200 dark:bg-navy-700" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">or</span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-navy-700" />
        </div>

        <GoogleSignInButton mode="login" redirectTo={redirectTo} />

        <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
          New to FlySmart?{' '}
          <Link to="/register" className="font-semibold text-blue-600 hover:underline dark:text-blue-400">
            Create an account
          </Link>
        </p>
        <p className="mt-3 text-center text-xs text-slate-400">
          Administrator?{' '}
          <Link to="/admin/login" className="font-semibold text-slate-600 hover:text-blue-600 dark:text-slate-300">
            Open Admin Command Portal &rarr;
          </Link>
        </p>
      </div>
    </div>
  );
}
