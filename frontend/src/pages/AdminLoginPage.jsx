import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { authApi } from '../services/api';

const SECURITY_PILLARS = [
  {
    icon: ShieldCheck,
    title: 'Role-Gated RBAC',
    desc: 'Strictly verifies admin role before issuing an access token.',
  },
  {
    icon: ShieldAlert,
    title: 'Brute-Force Lockout',
    desc: 'Automatically locks portal for 15 minutes after 5 failed attempts.',
  },
  {
    icon: KeyRound,
    title: 'Email 2FA OTP',
    desc: 'Optional or enforced 6-digit SHA-256 code sent to admin email.',
  },
  {
    icon: CheckCircle2,
    title: 'IP & Audit Trail',
    desc: 'Every login, failed attempt, and lockout is recorded in Auth Logs.',
  },
];

export default function AdminLoginPage() {
  const { adminLogin, adminVerifyOtp, isAuthenticated, isAdmin } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState('credentials'); // 'credentials' | 'otp'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [requireOtp, setRequireOtp] = useState(false);

  const [otp, setOtp] = useState('');
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(600);
  const [devOtpHint, setDevOtpHint] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [securityAlert, setSecurityAlert] = useState('');
  const [attemptsRemaining, setAttemptsRemaining] = useState(null);

  useEffect(() => {
    if (isAuthenticated && isAdmin) {
      navigate('/admin', { replace: true });
    }
  }, [isAuthenticated, isAdmin, navigate]);

  useEffect(() => {
    if (step !== 'otp' || otpSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setOtpSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, otpSecondsLeft]);

  const formatCountdown = (totalSeconds) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleSuccessRedirect = (res) => {
    const cleared = res?.security_summary?.cleared_failed_attempts || 0;
    if (cleared > 0) {
      addToast(
        `Welcome back, ${res.user.name}. Note: ${cleared} failed attempt(s) occurred before this login.`,
        'info'
      );
    } else {
      addToast(`Admin Portal unlocked — welcome, ${res.user.name}.`, 'success');
    }
    navigate('/admin', { replace: true });
  };

  const handleCredentialsSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setSecurityAlert('');
    setAttemptsRemaining(null);
    try {
      const res = await adminLogin({ email, password, require_otp: requireOtp });
      if (res?.requires_otp) {
        setStep('otp');
        setOtp('');
        setOtpSecondsLeft((res.otp_expires_minutes || 10) * 60);
        setDevOtpHint(res.dev_otp || '');
        addToast(`Verification code sent to ${res.email}.`, 'success');
      } else {
        handleSuccessRedirect(res);
      }
    } catch (err) {
      const data = err.response?.data || {};
      const msg = data.error || 'Administrator authentication failed.';
      setSecurityAlert(msg);
      if (typeof data.attempts_remaining === 'number') {
        setAttemptsRemaining(data.attempts_remaining);
      }
      addToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setSecurityAlert('');
    try {
      const res = await adminVerifyOtp({ email, otp });
      handleSuccessRedirect(res);
    } catch (err) {
      const data = err.response?.data || {};
      const msg = data.error || 'Invalid or expired verification code.';
      setSecurityAlert(msg);
      if (typeof data.attempts_remaining === 'number') {
        setAttemptsRemaining(data.attempts_remaining);
      }
      addToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    setResending(true);
    setSecurityAlert('');
    try {
      const res = await authApi.adminLogin({ email, password, require_otp: true });
      if (res?.requires_otp) {
        setOtp('');
        setOtpSecondsLeft((res.otp_expires_minutes || 10) * 60);
        setDevOtpHint(res.dev_otp || '');
        addToast(`Fresh verification code sent to ${res.email}.`, 'success');
      }
    } catch (err) {
      const msg = err.response?.data?.error || 'Could not resend verification code.';
      setSecurityAlert(msg);
      addToast(msg, 'error');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-140px)] bg-gradient-to-br from-slate-950 via-navy-950 to-slate-900 px-4 py-12 text-slate-100">
      <div className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-8 lg:grid-cols-12">
        {/* Left: Security Command Center Briefing */}
        <div className="space-y-6 lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-blue-300">
            <ShieldCheck className="h-4 w-4 text-blue-400" />
            FlySmart Admin Command Portal
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Protected Operations &amp; Security Access
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Dedicated gateway for FlySmart administrators to monitor live user activity, audit
            login/logout history, manage price alerts, and inspect system API health.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {SECURITY_PILLARS.map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 backdrop-blur-sm"
              >
                <div className="flex items-center gap-2 text-blue-400">
                  <item.icon className="h-4 w-4 shrink-0" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                    {item.title}
                  </h2>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Multi-Step Auth Card */}
        <div className="lg:col-span-6">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-7 shadow-2xl shadow-blue-950/50 backdrop-blur-xl sm:p-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <img
                  src="/flysmart-logo.png"
                  alt="FlySmart logo"
                  className="h-10 w-10 rounded-xl object-cover shadow-md"
                />
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    {step === 'credentials' ? 'Administrator Sign In' : 'Two-Factor Verification'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {step === 'credentials'
                      ? 'Step 1 of 2 · Verify admin credentials'
                      : 'Step 2 of 2 · Enter 6-digit email OTP'}
                  </p>
                </div>
              </div>
              <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                JWT · RBAC
              </span>
            </div>

            {securityAlert && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div>
                  <p className="font-semibold">{securityAlert}</p>
                  {attemptsRemaining !== null && attemptsRemaining > 0 && (
                    <p className="mt-1 text-rose-300/80">
                      Security warning: {attemptsRemaining} attempt(s) left before automatic lockout.
                    </p>
                  )}
                </div>
              </div>
            )}

            {step === 'credentials' ? (
              <form onSubmit={handleCredentialsSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="admin-email"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Admin Email Address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="admin-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@flysmart.com"
                      autoComplete="username"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                      required
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="admin-password"
                      className="text-xs font-semibold uppercase tracking-wider text-slate-400"
                    >
                      Admin Password
                    </label>
                    <Link
                      to="/forgot-password"
                      className="text-xs font-semibold text-blue-400 hover:underline"
                    >
                      Reset password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter administrator password"
                      autoComplete="current-password"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-9 pr-10 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-xs text-slate-300">
                    <KeyRound className="h-4 w-4 text-blue-400" />
                    Verify with Email 2FA OTP code
                  </span>
                  <input
                    type="checkbox"
                    checked={requireOtp}
                    onChange={(e) => setRequireOtp(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-800 text-blue-600 focus:ring-blue-500"
                  />
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-primary w-full py-3 font-semibold shadow-lg shadow-blue-600/30"
                >
                  {submitting ? 'Verifying Admin Credentials...' : 'Authenticate Admin Access'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleOtpSubmit} className="mt-6 space-y-4">
                <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3.5 text-xs text-blue-200">
                  A 6-digit security code was sent to <span className="font-bold">{email}</span>.
                  Expires in <span className="font-mono font-bold">{formatCountdown(otpSecondsLeft)}</span>.
                </div>

                {devOtpHint && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
                    Dev Mode Preview OTP: <span className="font-mono font-bold">{devOtpHint}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="admin-otp"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400"
                  >
                    6-Digit Verification Code
                  </label>
                  <input
                    id="admin-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 py-3 text-center font-mono text-xl font-bold tracking-[0.4em] text-white placeholder-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || otp.length !== 6}
                  className="btn-primary w-full py-3 font-semibold"
                >
                  {submitting ? 'Confirming OTP...' : 'Verify OTP & Enter Control Center'}
                </button>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setStep('credentials');
                      setSecurityAlert('');
                      setOtp('');
                    }}
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={resending}
                    className="inline-flex items-center gap-1 font-semibold text-blue-400 hover:underline disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
                    {resending ? 'Resending...' : 'Resend OTP'}
                  </button>
                </div>
              </form>
            )}

            <div className="mt-6 border-t border-slate-800 pt-4 text-center text-xs text-slate-400">
              Standard traveler account?{' '}
              <Link to="/login" className="font-semibold text-blue-400 hover:underline">
                Go to Traveler Sign In
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
