import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, BellPlus, Calendar, IndianRupee } from 'lucide-react';
import AirportAutocomplete from './AirportAutocomplete';
import { alertsApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getFutureDate } from '../utils/formatters';

export default function QuickPriceAlertForm({ onCreated }) {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { addToast } = useToast();

  const [origin, setOrigin] = useState('MAA');
  const [destination, setDestination] = useState('DEL');
  const [departureDate, setDepartureDate] = useState(getFutureDate(14));
  const [targetPrice, setTargetPrice] = useState(6500);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSwap = () => {
    const prev = origin;
    setOrigin(destination);
    setDestination(prev);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!origin || origin.length !== 3 || !destination || destination.length !== 3) {
      setError('Please select valid 3-letter origin and destination airports.');
      return;
    }
    if (origin === destination) {
      setError('Origin and destination airports cannot be the same.');
      return;
    }
    if (!departureDate) {
      setError('Please choose a departure date.');
      return;
    }
    if (!targetPrice || Number(targetPrice) <= 0) {
      setError('Please enter a valid target price.');
      return;
    }

    if (!isAuthenticated) {
      addToast('Please sign in to create and track your price alert.', 'info');
      navigate('/login', { state: { from: { pathname: '/dashboard' } } });
      return;
    }

    setSubmitting(true);
    try {
      const res = await alertsApi.create({
        origin: origin.toUpperCase(),
        destination: destination.toUpperCase(),
        departure_date: departureDate,
        target_price: Number(targetPrice),
        currency: 'INR',
        notification_enabled: true,
      });
      if (res.notification_sent) {
        addToast(res.notification_message || 'Target price reached! Notification sent.', 'success');
      } else if (res.alert?.current_price !== null && res.alert?.current_price !== undefined) {
        addToast('Price alert created! Live fare fetched and monitoring enabled.', 'success');
      } else {
        addToast(
          res.price_fetch_error
            ? `Alert saved — retrying live price check (${res.price_fetch_error}).`
            : 'Alert saved — retrying live price check...',
          'info'
        );
      }
      if (onCreated) {
        onCreated(res.alert);
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      const msg = err.response?.data?.error || 'Could not create price alert.';
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="glass-card rounded-2xl p-5 sm:p-7">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          Instant Fare Alert Setup
        </span>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Auto-checks live Google Flights fares &amp; notifies via Email / Telegram
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
        <div className="md:col-span-3">
          <AirportAutocomplete
            id="alert-origin"
            label="From"
            value={origin}
            onChange={setOrigin}
          />
        </div>

        <div className="flex justify-center md:col-span-1 md:pb-1">
          <button
            type="button"
            onClick={handleSwap}
            title="Swap airports"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-400 hover:text-blue-600 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-300 transition-colors"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>
        </div>

        <div className="md:col-span-3">
          <AirportAutocomplete
            id="alert-destination"
            label="To"
            value={destination}
            onChange={setDestination}
          />
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="alert-departure-date"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            Departure
          </label>
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400" />
            <input
              id="alert-departure-date"
              type="date"
              min={new Date().toISOString().split('T')[0]}
              value={departureDate}
              onChange={(e) => setDepartureDate(e.target.value)}
              className="input-field pl-9"
              required
            />
          </div>
        </div>

        <div className="md:col-span-3">
          <label
            htmlFor="alert-target-price"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            Target Price (INR)
          </label>
          <div className="relative">
            <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400" />
            <input
              id="alert-target-price"
              type="number"
              min={1}
              step="1"
              value={targetPrice}
              onChange={(e) => setTargetPrice(e.target.value)}
              className="input-field pl-9 font-bold"
              required
            />
          </div>
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </p>
      )}

      <div className="mt-4 flex justify-end">
        <button type="submit" disabled={submitting} className="btn-primary w-full sm:w-auto px-7 py-3 text-sm">
          <BellPlus className="h-4 w-4" />
          {submitting ? 'Fetching Live Fare & Saving...' : 'Create Price Alert'}
        </button>
      </div>
    </form>
  );
}
