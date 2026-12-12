import { useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { alertsApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatCurrency } from '../utils/formatters';
import { useNavigate } from 'react-router-dom';

export default function PriceAlertModal({ isOpen, onClose, flight, initialAlert = null, onSaved }) {
  const { isAuthenticated } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const defaultCurrent = initialAlert?.current_price ?? flight?.price ?? null;
  const defaultTarget =
    initialAlert?.target_price ??
    (defaultCurrent ? Math.max(100, Math.round(Number(defaultCurrent) * 0.85)) : 5500);

  const [origin, setOrigin] = useState(initialAlert?.origin || flight?.origin || 'MAA');
  const [destination, setDestination] = useState(
    initialAlert?.destination || flight?.destination || 'DEL'
  );
  const [departureDate, setDepartureDate] = useState(
    initialAlert?.departure_date || flight?.departure_date || new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0]
  );
  const [targetPrice, setTargetPrice] = useState(defaultTarget);
  const [currency, setCurrency] = useState(initialAlert?.currency || flight?.currency || 'INR');
  const [notificationEnabled, setNotificationEnabled] = useState(
    initialAlert?.notification_enabled ?? true
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const nextCurrent = initialAlert?.current_price ?? flight?.price ?? null;
    const nextTarget =
      initialAlert?.target_price ??
      (nextCurrent ? Math.max(100, Math.round(Number(nextCurrent) * 0.85)) : 5500);
    setOrigin(initialAlert?.origin || flight?.origin || 'MAA');
    setDestination(initialAlert?.destination || flight?.destination || 'DEL');
    setDepartureDate(
      initialAlert?.departure_date ||
        flight?.departure_date ||
        new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0]
    );
    setTargetPrice(nextTarget);
    setCurrency(initialAlert?.currency || flight?.currency || 'INR');
    setNotificationEnabled(initialAlert?.notification_enabled ?? true);
  }, [isOpen, flight, initialAlert]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      addToast('Please sign in to create and manage price alerts.', 'info');
      onClose();
      navigate('/login');
      return;
    }

    setSubmitting(true);
    try {
      let result;
      if (initialAlert) {
        result = await alertsApi.update(initialAlert.id, {
          target_price: Number(targetPrice),
          notification_enabled: notificationEnabled,
        });
        addToast(
          result.notification_sent
            ? result.notification_message || 'Target price reached! Notification sent.'
            : 'Price alert updated successfully.',
          'success'
        );
      } else {
        const payload = {
          origin: origin.toUpperCase(),
          destination: destination.toUpperCase(),
          departure_date: departureDate,
          provider_offer_reference: flight?.provider_offer_id || null,
          target_price: Number(targetPrice),
          currency,
          notification_enabled: notificationEnabled,
        };
        if (flight?.price !== undefined && flight?.price !== null) {
          payload.current_price = Number(flight.price);
        }
        result = await alertsApi.create(payload);
        addToast(
          result.notification_sent
            ? result.notification_message || 'Target price reached! Notification sent.'
            : 'Price alert created! We will notify you on fare changes.',
          'success'
        );
      }
      onSaved?.(result.alert);
      onClose();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to save price alert.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-navy-700 dark:bg-navy-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-navy-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {initialAlert ? 'Edit Price Alert' : 'Track Flight Price'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Get instant alerts via Telegram, Email &amp; Dashboard
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-navy-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Origin (IATA)</label>
              <input
                type="text"
                maxLength={3}
                disabled={Boolean(initialAlert)}
                value={origin}
                onChange={(e) => setOrigin(e.target.value.toUpperCase())}
                className="input-field uppercase font-semibold disabled:opacity-60"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Destination (IATA)</label>
              <input
                type="text"
                maxLength={3}
                disabled={Boolean(initialAlert)}
                value={destination}
                onChange={(e) => setDestination(e.target.value.toUpperCase())}
                className="input-field uppercase font-semibold disabled:opacity-60"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Departure Date</label>
              <input
                type="date"
                disabled={Boolean(initialAlert)}
                value={departureDate}
                onChange={(e) => setDepartureDate(e.target.value)}
                className="input-field disabled:opacity-60"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Currency</label>
              <select
                disabled={Boolean(initialAlert)}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="input-field disabled:opacity-60"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl bg-blue-50/70 p-3.5 dark:bg-navy-800/70">
            {defaultCurrent !== null ? (
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>Current observed price</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {formatCurrency(defaultCurrent, currency)}
                </span>
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Current live fare will be fetched automatically when the alert is created.
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">
              Target Price ({currency})
            </label>
            <input
              type="number"
              min={1}
              step="1"
              value={targetPrice}
              onChange={(e) => setTargetPrice(e.target.value)}
              className="input-field text-base font-bold"
              required
            />
            <p className="mt-1 text-xs text-slate-400">
              Alert triggers immediately when fare drops to or below this amount.
            </p>
          </div>

          <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-navy-700 cursor-pointer">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Enable automated notifications
            </span>
            <input
              type="checkbox"
              checked={notificationEnabled}
              onChange={(e) => setNotificationEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Saving...' : initialAlert ? 'Save Changes' : 'Create Price Alert'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
