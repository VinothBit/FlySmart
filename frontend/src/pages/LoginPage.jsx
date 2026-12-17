import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, Lock, Mail } from 'lucide-react';
import GoogleSignInButton from '../components/GoogleSignInButton';
import OtpVerificationStep from '../components/OtpVerificationStep';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { authApi } from '../services/api';

export default function LoginPage() {
  const { login, verifyLoginOtp } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/dashboard';

  const [step, setStep] = useState('credentials'); // 'credentials' | 'otp'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [requireOtp, setRequireOtp] = useState(true);

  const [otp, setOtp] = useState('');
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(120);
  const [devOtpHint, setDevOtpHint] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (step !== 'otp' || otpSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setOtpSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, otpSecondsLeft]);

  const navigateAfterLogin = (res) => {
    addToast(`Welcome back, ${res.user.name}!`, 'success');
    navigate(res.user.role === 'admin' && redirectTo === '/dashboard' ? '/admin' : redirectTo, {
      replace: true,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await login({ email, password, require_otp: requireOtp });
      if (res?.requires_otp) {
        setStep('otp');
        setOtp('');
        setOtpSecondsLeft((res.otp_expires_minutes || 2) * 60);
        setDevOtpHint(res.dev_otp || '');
        addToast(`Verification code sent to ${res.email}.`, 'success');
      } else {
        navigateAfterLogin(res);
      }
    } catch (err) {
      addToast(err.response?.data?.error || 'Invalid email or password.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await verifyLoginOtp({ email, otp });
      navigateAfterLogin(res);
    } catch (err) {
      addToast(err.response?.data?.error || 'Invalid or expired verification code.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    setResending(true);
    try {
      const res = await authApi.login({ email, password, require_otp: true });
      if (res?.requires_otp) {
        setOtp('');
        setOtpSecondsLeft((res.otp_expires_minutes || 2) * 60);
        setDevOtpHint(res.dev_otp || '');
        addToast(`Fresh verification code sent to ${res.email}.`, 'success');
      }
    } catch (err) {
      addToast(err.response?.data?.error || 'Could not resend verification code.', 'error');
    } finally {
      setResending(false);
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
            {step === 'credentials' ? 'Sign in to FlySmart' : 'Verify Your Sign-In'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {step === 'credentials'
              ? 'Access your tracked routes and live price alerts'
              : 'Enter the 6-digit OTP sent to your email'}
          </p>
        </div>

        {step === 'credentials' ? (
          <>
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
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="input-field pl-9 pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-navy-700 dark:bg-navy-900/60">
                <span className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <KeyRound className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  Verify with Email OTP (2-min code)
                </span>
                <input
                  type="checkbox"
                  checked={requireOtp}
                  onChange={(e) => setRequireOtp(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>

              <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
                {submitting ? 'Signing in...' : requireOtp ? 'Continue & Send OTP' : 'Sign In'}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200 dark:bg-navy-700" />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">or</span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-navy-700" />
            </div>

            <GoogleSignInButton mode="login" redirectTo={redirectTo} />
          </>
        ) : (
          <OtpVerificationStep
            email={email}
            otp={otp}
            onOtpChange={setOtp}
            secondsLeft={otpSecondsLeft}
            devOtpHint={devOtpHint}
            submitting={submitting}
            resending={resending}
            onSubmit={handleOtpSubmit}
            onBack={() => {
              setStep('credentials');
              setOtp('');
            }}
            onResend={handleResendOtp}
            submitLabel="Verify OTP & Sign In"
          />
        )}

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
