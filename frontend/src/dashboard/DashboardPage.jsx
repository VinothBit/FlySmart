import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  BellOff,
  BellPlus,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Plane,
  RefreshCw,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import { alertsApi, notificationsApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatCurrency, formatDateTime, formatDuration, formatTime } from '../utils/formatters';
import PriceHistoryChart from '../components/PriceHistoryChart';
import PriceAlertModal from '../components/PriceAlertModal';
import QuickPriceAlertForm from '../components/QuickPriceAlertForm';

export default function DashboardPage() {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [alerts, setAlerts] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [selectedAlert, setSelectedAlert] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAlert, setEditingAlert] = useState(null);
  const [checkingId, setCheckingId] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [alertsRes, notifRes] = await Promise.all([
        alertsApi.list(),
        notificationsApi.list(),
      ]);
      const alertList = alertsRes.alerts || [];
      setAlerts(alertList);
      setNotifications(notifRes.notifications || []);
      if (alertList.length > 0) {
        setSelectedAlert((prev) => alertList.find((a) => a.id === prev?.id) || alertList[0]);
      } else {
        setSelectedAlert(null);
      }
    } catch {
      addToast('Failed to load dashboard data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!selectedAlert?.id) {
      setHistory([]);
      return;
    }
    alertsApi
      .getHistory(selectedAlert.id)
      .then((res) => setHistory(res.history || []))
      .catch(() => setHistory([]));
  }, [selectedAlert]);

  const handleToggleAlert = async (alert) => {
    try {
      const res = await alertsApi.update(alert.id, {
        notification_enabled: !alert.notification_enabled,
        alert_status: !alert.notification_enabled ? 'active' : 'paused',
      });
      setAlerts((prev) => prev.map((a) => (a.id === alert.id ? res.alert : a)));
      addToast(
        res.alert.notification_enabled ? 'Price tracking enabled.' : 'Price tracking paused.',
        'info'
      );
    } catch {
      addToast('Could not update alert status.', 'error');
    }
  };

  const handleDeleteAlert = async (id) => {
    try {
      await alertsApi.remove(id);
      setAlerts((prev) => prev.filter((a) => a.id !== id));
      if (selectedAlert?.id === id) setSelectedAlert(null);
      addToast('Price alert deleted.', 'success');
    } catch {
      addToast('Could not delete price alert.', 'error');
    }
  };

  const handleCheckNow = async (alert) => {
    setCheckingId(alert.id);
    try {
      const res = await alertsApi.checkNow(alert.id);
      await loadDashboard();
      if (res.alert?.id === selectedAlert?.id) {
        const hist = await alertsApi.getHistory(alert.id);
        setHistory(hist.history || []);
      }
      addToast(
        `Checked fare: ${formatCurrency(res.observed_price, alert.currency)}`,
        res.notification_sent ? 'success' : 'info'
      );
    } catch {
      addToast('Price check failed.', 'error');
    } finally {
      setCheckingId(null);
    }
  };

  const handleMarkRead = async (notifId) => {
    try {
      await notificationsApi.markRead(notifId);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, read_status: true } : n))
      );
    } catch {
      addToast('Could not mark notification read.', 'error');
    }
  };

  const getGoogleFlightsUrl = (alert) => {
    if (!alert) return null;
    if (alert.google_flights_url) return alert.google_flights_url;
    if (alert.origin && alert.destination && alert.departure_date) {
      const q = encodeURIComponent(
        `Flights from ${alert.origin} to ${alert.destination} on ${alert.departure_date}`
      );
      return `https://www.google.com/travel/flights?q=${q}&curr=${encodeURIComponent(alert.currency || 'INR')}`;
    }
    return null;
  };

  const activeAlertsCount = alerts.filter((a) => a.alert_status === 'active').length;
  const targetHitsCount = alerts.filter(
    (a) => a.current_price !== null && Number(a.current_price) <= Number(a.target_price)
  ).length;
  const priceDropsCount = notifications.filter((n) =>
    ['PRICE_DROP', 'TARGET_REACHED'].includes(n.notification_type)
  ).length;
  const unreadInApp = notifications.filter(
    (n) => !n.read_status && n.delivery_channel === 'in_app'
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-navy-900 dark:text-white sm:text-3xl">
            Welcome back, {user?.name || 'Traveler'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Monitor live fare drops, inspect price history, and manage your alert notifications.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingAlert(null);
            setModalOpen(true);
          }}
          className="btn-primary"
        >
          <BellPlus className="h-4 w-4" /> New Price Alert
        </button>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Tracked Routes',
            value: alerts.length,
            icon: Plane,
            color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-400',
          },
          {
            label: 'Active Price Alerts',
            value: activeAlertsCount,
            icon: Bell,
            color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 dark:text-indigo-400',
          },
          {
            label: 'Target Hits',
            value: targetHitsCount,
            icon: CheckCircle2,
            color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400',
          },
          {
            label: 'Alerts Dispatched',
            value: priceDropsCount,
            icon: TrendingDown,
            color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-400',
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900"
          >
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {stat.label}
              </p>
              <p className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white">
                {loading ? '—' : stat.value}
              </p>
            </div>
            <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${stat.color}`}>
              <stat.icon className="h-6 w-6" />
            </div>
          </div>
        ))}
      </div>

      {/* Quick Create Price Alert */}
      {unreadInApp.length > 0 && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Unread Fare Alerts ({unreadInApp.length})
            </span>
          </div>
          <div className="space-y-2">
            {unreadInApp.slice(0, 3).map((n) => (
              <div key={n.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/80 px-3.5 py-2.5 dark:bg-navy-900/70">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{n.message}</p>
                <div className="flex items-center gap-2 shrink-0">
                  {n.google_flights_url && (
                    <a
                      href={n.google_flights_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      View Flight <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    className="btn-secondary py-1 px-2.5 text-xs"
                  >
                    <Check className="h-3.5 w-3.5" /> Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <h2 className="mb-3 font-display text-lg font-bold text-navy-900 dark:text-white">
          Set a New Price Alert
        </h2>
        <QuickPriceAlertForm onCreated={() => loadDashboard()} />
      </div>

      {/* Alerts & Price History Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white">
              Tracked Flights ({alerts.length})
            </h2>
          </div>

          {alerts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-navy-700 dark:bg-navy-900">
              <Bell className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">
                No price alerts yet
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Create an alert to track fares automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {alerts.map((alert) => {
                const isSelected = selectedAlert?.id === alert.id;
                const targetHit =
                  alert.current_price !== null &&
                  Number(alert.current_price) <= Number(alert.target_price);
                return (
                  <div
                    key={alert.id}
                    onClick={() => setSelectedAlert(alert)}
                    className={`cursor-pointer rounded-2xl border p-4 transition-all ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/40 shadow-sm dark:border-blue-500 dark:bg-navy-800'
                        : 'border-slate-200 bg-white hover:border-blue-300 dark:border-navy-800 dark:bg-navy-900'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                            {alert.origin} &rarr; {alert.destination}
                          </span>
                          {targetHit && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                              TARGET HIT
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          Depart: {alert.departure_date} &middot; Status:{' '}
                          <span className="capitalize font-semibold">{alert.alert_status}</span>
                        </p>
                        {(alert.airline || alert.data_source) && (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              {alert.airline ? `${alert.airline}${alert.flight_number ? ` (${alert.flight_number})` : ''}` : ''}
                            </span>
                            {alert.departure_time ? ` · ${formatTime(alert.departure_time)} → ${formatTime(alert.arrival_time)}` : ''}
                            {typeof alert.stops === 'number' ? ` · ${alert.stops === 0 ? 'Non-stop' : `${alert.stops} stop${alert.stops > 1 ? 's' : ''}`}` : ''}
                            {alert.data_source ? ` · ${alert.data_source === 'google_flights' ? 'Live Google Flights' : alert.data_source}` : ''}
                          </p>
                        )}
                      </div>

                      <div className="text-right">
                        <p className="font-display text-lg font-extrabold text-blue-600 dark:text-blue-400">
                          {formatCurrency(alert.current_price, alert.currency)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Target: {formatCurrency(alert.target_price, alert.currency)}
                        </p>
                      </div>
                    </div>

                    <div
                      className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-navy-700"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-[11px] text-slate-400">
                        {alert.last_checked_at
                          ? `Checked ${formatDateTime(alert.last_checked_at)}`
                          : 'Pending first check'}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {getGoogleFlightsUrl(alert) && (
                          <a
                            href={getGoogleFlightsUrl(alert)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open on Google Flights"
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                          >
                            Flights <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCheckNow(alert)}
                          disabled={checkingId === alert.id}
                          title="Run immediate price check"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-navy-600 dark:text-slate-300"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${checkingId === alert.id ? 'animate-spin' : ''}`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleAlert(alert)}
                          title={alert.notification_enabled ? 'Pause alert' : 'Enable alert'}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-navy-600 dark:text-slate-300"
                        >
                          {alert.notification_enabled ? (
                            <Bell className="h-3.5 w-3.5 text-blue-600" />
                          ) : (
                            <BellOff className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAlert(alert);
                            setModalOpen(true);
                          }}
                          title="Edit target price"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-navy-600 dark:text-slate-300"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAlert(alert.id)}
                          title="Delete alert"
                          className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-navy-800 dark:bg-navy-900 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white">
                Price History Analytics
              </h2>
              <p className="text-xs text-slate-500">
                {selectedAlert
                  ? `${selectedAlert.origin} → ${selectedAlert.destination} (${selectedAlert.departure_date})`
                  : 'Select a tracked route to inspect price history'}
              </p>
            </div>
            {selectedAlert && (
              <div className="flex items-center gap-2">
                {getGoogleFlightsUrl(selectedAlert) && (
                  <a
                    href={getGoogleFlightsUrl(selectedAlert)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary py-1.5 px-3 text-xs"
                  >
                    View on Google Flights <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleCheckNow(selectedAlert)}
                  disabled={checkingId === selectedAlert.id}
                  className="btn-secondary py-1.5 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingId === selectedAlert.id ? 'animate-spin' : ''}`} />
                  Check Live Price
                </button>
              </div>
            )}
          </div>

          {selectedAlert && (selectedAlert.airline || selectedAlert.flight_number) && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-3 dark:border-navy-700 dark:bg-navy-800/70">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  Cheapest Live Flight
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {selectedAlert.airline || 'Airline'}{' '}
                  {selectedAlert.flight_number ? `(${selectedAlert.flight_number})` : ''}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {selectedAlert.departure_time
                    ? `${formatTime(selectedAlert.departure_time)} → ${formatTime(selectedAlert.arrival_time)}`
                    : 'Schedule pending'}
                  {selectedAlert.duration_minutes ? ` · ${formatDuration(selectedAlert.duration_minutes)}` : ''}
                  {typeof selectedAlert.stops === 'number'
                    ? ` · ${selectedAlert.stops === 0 ? 'Non-stop' : `${selectedAlert.stops} stop${selectedAlert.stops > 1 ? 's' : ''}`}`
                    : ''}
                </p>
              </div>
              <div className="text-right">
                <p className="font-display text-lg font-extrabold text-blue-600 dark:text-blue-400">
                  {formatCurrency(selectedAlert.current_price, selectedAlert.currency)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {selectedAlert.data_source === 'google_flights' ? 'Google Flights Live' : selectedAlert.data_source || 'Live Feed'}
                </p>
              </div>
            </div>
          )}

          <PriceHistoryChart
            history={history}
            targetPrice={selectedAlert?.target_price}
            currency={selectedAlert?.currency || 'INR'}
          />

          {selectedAlert?.available_flights?.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-4 dark:border-navy-800">
              <div className="mb-2.5 flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Live Google Flights Found ({selectedAlert.offers_count || selectedAlert.available_flights.length})
                </h3>
                <span className="text-[11px] text-slate-400">Sorted by lowest fare</span>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {selectedAlert.available_flights.map((f, idx) => (
                  <div
                    key={`${f.flight_number || f.airline}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 dark:border-navy-700 dark:bg-navy-800/50"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {f.airline} {f.flight_number ? `(${f.flight_number})` : ''}
                        </span>
                        {idx === 0 && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                            Lowest
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {f.departure_time ? `${formatTime(f.departure_time)} → ${formatTime(f.arrival_time)}` : '—'}
                        {f.duration_minutes ? ` · ${formatDuration(f.duration_minutes)}` : ''}
                        {typeof f.stops === 'number'
                          ? ` · ${f.stops === 0 ? 'Non-stop' : `${f.stops} stop${f.stops > 1 ? 's' : ''}`}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-display text-sm font-bold text-blue-600 dark:text-blue-400">
                        {formatCurrency(f.price, f.currency || selectedAlert.currency)}
                      </span>
                      {getGoogleFlightsUrl(selectedAlert) && (
                        <a
                          href={getGoogleFlightsUrl(selectedAlert)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-600 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-200"
                        >
                          View <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Notifications */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-navy-800 dark:bg-navy-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white">
            Recent Notifications
          </h2>
          <Link to="/profile" className="text-xs font-semibold text-blue-600 hover:underline">
            Configure Channels &rarr;
          </Link>
        </div>

        {notifications.length === 0 ? (
          <p className="text-sm text-slate-500">No notifications triggered yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-navy-800">
            {notifications.slice(0, 8).map((n) => (
              <div key={n.id} className="flex items-start justify-between gap-4 py-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                        n.notification_type === 'PRICE_DROP' || n.notification_type === 'TARGET_REACHED'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {n.notification_type}
                    </span>
                    <span className="text-xs text-slate-400">
                      via {n.delivery_channel} &middot; {formatDateTime(n.created_at)}
                    </span>
                    {!n.read_status && (
                      <span className="h-2 w-2 rounded-full bg-blue-600" title="Unread" />
                    )}
                  </div>
                  <p className="text-sm text-slate-800 dark:text-slate-200">{n.message}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {n.google_flights_url && (
                    <a
                      href={n.google_flights_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                    >
                      View Flight <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {!n.read_status && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className="btn-secondary py-1 px-2.5 text-xs"
                    >
                      <Check className="h-3.5 w-3.5" /> Mark Read
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <PriceAlertModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingAlert(null);
        }}
        initialAlert={editingAlert}
        onSaved={() => loadDashboard()}
      />
    </div>
  );
}
