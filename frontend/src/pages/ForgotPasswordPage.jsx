import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft } from 'lucide-react';
import { authApi } from '../services/api';
import { useToast } from '../context/ToastContext';

export default function ForgotPasswordPage() {
  const { addToast } = useToast();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetInfo, setResetInfo] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await authApi.forgotPassword({ email });
      setResetInfo(res);
      addToast(res.message || 'Password reset instructions sent.', 'success');
    } catch (err) {
      addToast(err.response?.data?.error || 'Could not initiate password reset.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-140px)] items-center justify-center px-4 py-12">
      <div className="glass-card w-full max-w-md rounded-2xl p-8">
        <h1 className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">
          Forgot Password
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Enter your registered email address to receive a password reset token.
        </p>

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

          <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
            {submitting ? 'Sending...' : 'Send Reset Token'}
          </button>
        </form>

        {resetInfo && !resetInfo.dev_reset_token && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
            <p className="font-bold">Check your inbox</p>
            <p className="mt-1">
              If an account exists for <strong>{email}</strong>, we sent a password reset link and token (valid for 30 minutes).
            </p>
            <Link
              to="/reset-password"
              className="mt-2 inline-block font-semibold text-emerald-700 underline dark:text-emerald-300"
            >
              Already have the token? Reset Password &rarr;
            </Link>
          </div>
        )}

        {resetInfo?.dev_reset_token && (
          <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
            <p className="font-bold">Development Reset Token:</p>
            <code className="mt-1 block break-all rounded bg-white/80 p-2 text-[11px] dark:bg-navy-900">
              {resetInfo.dev_reset_token}
            </code>
            <Link
              to={`/reset-password?token=${encodeURIComponent(resetInfo.dev_reset_token)}`}
              className="mt-2 inline-block font-semibold text-blue-700 underline dark:text-blue-300"
            >
              Proceed to Reset Password &rarr;
            </Link>
          </div>
        )}

        <Link
          to="/login"
          className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-blue-600 dark:text-slate-300"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Sign In
        </Link>
      </div>
    </div>
  );
}
