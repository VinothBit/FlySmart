import { ArrowLeft, RefreshCw } from 'lucide-react';

function formatCountdown(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function OtpVerificationStep({
  email,
  otp,
  onOtpChange,
  secondsLeft,
  devOtpHint,
  submitting,
  resending,
  onSubmit,
  onBack,
  onResend,
  submitLabel = 'Verify OTP & Sign In',
  dark = false,
}) {
  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <div
        className={`rounded-xl border p-3.5 text-xs ${
          dark
            ? 'border-blue-500/30 bg-blue-500/10 text-blue-200'
            : 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200'
        }`}
      >
        A 6-digit security code was sent to <span className="font-bold">{email}</span>. Expires in{' '}
        <span className={`font-mono font-bold ${secondsLeft <= 30 ? 'text-rose-500' : ''}`}>
          {formatCountdown(secondsLeft)}
        </span>
        .
      </div>

      {devOtpHint && (
        <div
          className={`rounded-xl border px-3.5 py-2 text-xs ${
            dark
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
              : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200'
          }`}
        >
          Dev Mode Preview OTP: <span className="font-mono font-bold">{devOtpHint}</span>
        </div>
      )}

      <div>
        <label
          htmlFor="otp-code-input"
          className={`mb-1.5 block text-xs font-semibold uppercase tracking-wider ${
            dark ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          6-Digit Verification Code
        </label>
        <input
          id="otp-code-input"
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={otp}
          onChange={(e) => onOtpChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="000000"
          className={
            dark
              ? 'w-full rounded-xl border border-slate-700 bg-slate-950 py-3 text-center font-mono text-xl font-bold tracking-[0.4em] text-white placeholder-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30'
              : 'input-field py-3 text-center font-mono text-xl font-bold tracking-[0.4em]'
          }
          required
        />
      </div>

      <button type="submit" disabled={submitting || otp.length !== 6} className="btn-primary w-full py-3 font-semibold">
        {submitting ? 'Verifying OTP...' : submitLabel}
      </button>

      <div className="flex items-center justify-between pt-1 text-xs">
        <button
          type="button"
          onClick={onBack}
          className={`inline-flex items-center gap-1 ${
            dark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
          }`}
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <button
          type="button"
          onClick={onResend}
          disabled={resending}
          className="inline-flex items-center gap-1 font-semibold text-blue-500 hover:underline disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
          {resending ? 'Resending...' : 'Resend OTP'}
        </button>
      </div>
    </form>
  );
}
