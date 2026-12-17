import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Bell,
  Clock,
  KeyRound,
  LogIn,
  LogOut,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { adminApi, authApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatCurrency, formatDateTime } from '../utils/formatters';

export default function AdminDashboardPage() {
  const { user, updateUserState } = useAuth();
  const { addToast } = useToast();
  const [toggling2FA, setToggling2FA] = useState(false);
  const [tab, setTab] = useState('users'); // users | activity | auth_logs | alerts | notifications | errors
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [activities, setActivities] = useState([]);
  const [activityUserId, setActivityUserId] = useState('');
  const [authLogs, setAuthLogs] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [errors, setErrors] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [dash, u, actRes, logsRes, a, n, e] = await Promise.all([
        adminApi.getDashboard(),
        adminApi.getUsers(),
        adminApi.getActivity(activityUserId),
        adminApi.getAuthLogs(),
        adminApi.getAlerts(),
        adminApi.getNotifications(),
        adminApi.getErrors(),
      ]);
      setStats(dash.stats);
      setUsers(u.users || []);
      setActivities(actRes.activities || []);
      setAuthLogs(logsRes.logs || []);
      setAlerts(a.alerts || []);
      setNotifications(n.notifications || []);
      setErrors(e.errors || []);
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to load admin analytics.', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast, activityUserId]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const toggleUserActive = async (u) => {
    try {
      const res = await adminApi.updateUser(u.id, { is_active: !(u.is_active ?? true) });
      setUsers((prev) => prev.map((item) => (item.id === u.id ? res.user : item)));
      addToast(`User ${res.user.email} updated.`, 'success');
    } catch (err) {
      addToast(err.response?.data?.error || 'Could not update user.', 'error');
    }
  };

  const isTwoFactorOn = user?.admin_two_factor_enabled ?? true;

  const toggleTwoFactor = async () => {
    const nextVal = !isTwoFactorOn;
    setToggling2FA(true);
    try {
      const res = await authApi.updateAdminSecurity({ two_factor_enabled: nextVal });
      if (res?.user) {
        updateUserState(res.user);
      }
      addToast(res.message || 'Admin 2FA setting updated.', 'success');
    } catch (err) {
      addToast(err.response?.data?.error || 'Could not update 2FA setting.', 'error');
    } finally {
      setToggling2FA(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-600">
            <ShieldCheck className="h-4 w-4" /> Admin Operations
          </span>
          <h1 className="font-display text-2xl font-extrabold text-navy-900 dark:text-white sm:text-3xl">
            Platform Control Center
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleTwoFactor}
            disabled={toggling2FA}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
              isTwoFactorOn
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-300'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Admin 2FA OTP: {isTwoFactorOn ? 'ON' : 'OFF'}
          </button>
          <button type="button" onClick={loadAdminData} className="btn-secondary">
            Refresh Stats
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-7">
        {[
          { label: 'Total Users', value: stats?.total_users ?? 0, icon: Users },
          { label: 'Logged In Now', value: stats?.online_users ?? 0, icon: UserCheck },
          { label: 'Total Logins', value: stats?.total_logins ?? 0, icon: LogIn },
          { label: 'Total Logouts', value: stats?.total_logouts ?? 0, icon: LogOut },
          { label: 'Activities', value: stats?.total_activities ?? 0, icon: Activity },
          { label: 'Active Alerts', value: stats?.active_alerts ?? 0, icon: Bell },
          { label: 'API Errors', value: stats?.api_errors ?? 0, icon: AlertOctagon },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-navy-800 dark:bg-navy-900"
          >
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-xs font-semibold uppercase">{item.label}</span>
              <item.icon className="h-4 w-4 text-blue-600" />
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-navy-900 dark:text-white">
              {loading ? '—' : item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Tab Switcher */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-navy-800">
        {[
          { key: 'users', label: `Users (${users.length})` },
          { key: 'activity', label: `User Activity (${activities.length})` },
          { key: 'auth_logs', label: `Login / Logout History (${authLogs.length})` },
          { key: 'alerts', label: `Price Alerts (${alerts.length})` },
          { key: 'notifications', label: `Notifications (${notifications.length})` },
          { key: 'errors', label: `API Errors (${errors.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
              tab === t.key
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-navy-800 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-navy-800 dark:bg-navy-900">
        {tab === 'users' && (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs uppercase text-slate-400 dark:border-navy-800">
                <th className="py-3 px-3">User</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">Session</th>
                <th className="py-3 px-3">Logins</th>
                <th className="py-3 px-3">Alerts</th>
                <th className="py-3 px-3">Last Activity</th>
                <th className="py-3 px-3">Last Login</th>
                <th className="py-3 px-3">Last Logout</th>
                <th className="py-3 px-3">Joined</th>
                <th className="py-3 px-3">Account</th>
                <th className="py-3 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 px-3">
                    <p className="font-semibold text-slate-900 dark:text-white">{u.name}</p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                    {u.phone && <p className="text-[11px] text-slate-400">{u.phone}</p>}
                  </td>
                  <td className="py-3 px-3 uppercase text-xs font-bold text-blue-600">{u.role}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                        u.is_online
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-slate-400'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${u.is_online ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                      {u.is_online ? 'Online' : 'Logged Out'}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-semibold">{u.login_count ?? 0}</td>
                  <td className="py-3 px-3 font-semibold">{u.alerts_count ?? 0}</td>
                  <td className="py-3 px-3 max-w-[220px]">
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate" title={u.last_action || ''}>
                      {u.last_action || '—'}
                    </p>
                    <p className="text-[11px] text-slate-400 whitespace-nowrap">
                      {formatDateTime(u.last_active_at || u.last_login_at)}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTime(u.last_login_at)}
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTime(u.last_logout_at)}
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTime(u.created_at)}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        u.is_active !== false
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {u.is_active !== false ? 'Active' : 'Suspended'}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActivityUserId(u.id);
                          setTab('activity');
                        }}
                        className="btn-secondary py-1 px-2.5 text-xs"
                      >
                        Activity
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleUserActive(u)}
                        className="btn-secondary py-1 px-3 text-xs"
                      >
                        {u.is_active !== false ? 'Suspend' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'activity' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Real-Time User Activity Feed
              </p>
              <div className="flex items-center gap-2">
                <select
                  value={activityUserId}
                  onChange={(e) => setActivityUserId(e.target.value)}
                  className="input-field py-1.5 text-xs w-56"
                  aria-label="Filter activity by user"
                >
                  <option value="">All Users</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.email})
                    </option>
                  ))}
                </select>
                {activityUserId && (
                  <button
                    type="button"
                    onClick={() => setActivityUserId('')}
                    className="btn-secondary py-1.5 px-3 text-xs"
                  >
                    Clear Filter
                  </button>
                )}
              </div>
            </div>

            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase text-slate-400 dark:border-navy-800">
                  <th className="py-3 px-3">Action</th>
                  <th className="py-3 px-3">User</th>
                  <th className="py-3 px-3">Activity Details</th>
                  <th className="py-3 px-3">IP Address</th>
                  <th className="py-3 px-3">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                {activities.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-sm text-slate-500">
                      No user activity recorded yet.
                    </td>
                  </tr>
                ) : (
                  activities.map((act) => (
                    <tr key={act.id}>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            act.action === 'delete_alert'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : act.action === 'logout'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : act.action === 'create_alert' || act.action === 'login'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                          }`}
                        >
                          {act.action.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{act.user_name || '—'}</p>
                        <p className="text-xs text-slate-500">{act.user_email}</p>
                      </td>
                      <td className="py-3 px-3 text-slate-700 dark:text-slate-200">{act.description}</td>
                      <td className="py-3 px-3 text-xs font-mono text-slate-500">{act.ip_address || '—'}</td>
                      <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(act.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'auth_logs' && (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs uppercase text-slate-400 dark:border-navy-800">
                <th className="py-3 px-3">Event</th>
                <th className="py-3 px-3">User</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">IP Address</th>
                <th className="py-3 px-3">Time</th>
                <th className="py-3 px-3">Browser / Device</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {authLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-sm text-slate-500">
                    No login or logout events recorded yet.
                  </td>
                </tr>
              ) : (
                authLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                          log.event.includes('failed') ||
                          log.event.includes('denied') ||
                          log.event.includes('lockout')
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : log.event === 'admin_otp_sent' || log.event === 'login_otp_sent'
                            ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                            : log.event === 'logout'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : log.event === 'register'
                            ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        <Clock className="h-3 w-3" />
                        {log.event}
                      </span>
                      {log.details && (
                        <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{log.details}</p>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{log.name || '—'}</p>
                      <p className="text-xs text-slate-500">{log.email}</p>
                    </td>
                    <td className="py-3 px-3 uppercase text-xs font-bold text-blue-600">{log.role}</td>
                    <td className="py-3 px-3 text-xs font-mono text-slate-500">{log.ip_address || '—'}</td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-400 max-w-xs truncate" title={log.user_agent}>
                      {log.user_agent || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {tab === 'alerts' && (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs uppercase text-slate-400 dark:border-navy-800">
                <th className="py-3 px-3">User</th>
                <th className="py-3 px-3">Route</th>
                <th className="py-3 px-3">Depart Date</th>
                <th className="py-3 px-3">Current</th>
                <th className="py-3 px-3">Target</th>
                <th className="py-3 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {alerts.map((a) => (
                <tr key={a.id}>
                  <td className="py-3 px-3">
                    <p className="font-semibold text-slate-900 dark:text-white">{a.user_name || '—'}</p>
                    <p className="text-xs text-slate-500">{a.user_email || a.user_id}</p>
                  </td>
                  <td className="py-3 px-3 font-bold">
                    {a.origin} &rarr; {a.destination}
                  </td>
                  <td className="py-3 px-3">{a.departure_date}</td>
                  <td className="py-3 px-3">{formatCurrency(a.current_price, a.currency)}</td>
                  <td className="py-3 px-3 text-emerald-600 font-semibold">
                    {formatCurrency(a.target_price, a.currency)}
                  </td>
                  <td className="py-3 px-3 uppercase text-xs font-bold">{a.alert_status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'notifications' && (
          <div className="divide-y divide-slate-100 dark:divide-navy-800">
            {notifications.map((n) => (
              <div key={n.id} className="py-3 px-2 flex justify-between gap-4">
                <div>
                  <span className="text-xs font-bold text-blue-600">{n.notification_type}</span>
                  <p className="text-sm">{n.message}</p>
                </div>
                <span className="text-xs text-slate-400 shrink-0">
                  {n.delivery_channel} ({n.delivery_status})
                </span>
              </div>
            ))}
          </div>
        )}

        {tab === 'errors' && (
          <div className="divide-y divide-slate-100 dark:divide-navy-800">
            {errors.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No API errors recorded.</p>
            ) : (
              errors.map((err, idx) => (
                <div key={err.id || idx} className="py-3 px-2">
                  <p className="text-xs font-bold text-rose-600">
                    {err.service} &middot; {formatDateTime(err.created_at)}
                  </p>
                  <p className="text-sm text-slate-700 dark:text-slate-300">{err.message}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
