import { useState } from 'react';
import { Bell, Mail, Phone, Save, Send, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../services/api';
import { useToast } from '../context/ToastContext';

export default function ProfilePage() {
  const { user, updateUserState } = useAuth();
  const { addToast } = useToast();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [prefs, setPrefs] = useState({
    email_enabled: user?.notification_preferences?.email_enabled ?? true,
    telegram_enabled: user?.notification_preferences?.telegram_enabled ?? true,
    in_app_enabled: user?.notification_preferences?.in_app_enabled ?? true,
    telegram_chat_id: user?.notification_preferences?.telegram_chat_id || '',
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authApi.updateProfile({
        name,
        phone,
        notification_preferences: prefs,
      });
      updateUserState(res.user);
      addToast('Profile and notification preferences updated.', 'success');
    } catch (err) {
      addToast(err.response?.data?.error || 'Could not update profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">
        Account &amp; Notification Settings
      </h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Manage your personal details and configure how FlySmart sends price drop alerts.
      </p>

      <form
        onSubmit={handleSave}
        className="mt-6 space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-navy-800 dark:bg-navy-900"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Full Name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-field pl-9"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                value={user?.email || ''}
                disabled
                className="input-field pl-9 opacity-60"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Phone Number
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="input-field pl-9"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Account Role
            </label>
            <input
              type="text"
              value={(user?.role || 'user').toUpperCase()}
              disabled
              className="input-field font-semibold opacity-60"
            />
          </div>
        </div>

        <div className="border-t border-slate-100 pt-6 dark:border-navy-800">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
            <Bell className="h-5 w-5 text-blue-600" /> Notification Channels
          </h2>

          <div className="mt-4 space-y-3">
            <label className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 dark:border-navy-700 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">In-App Notifications</p>
                <p className="text-xs text-slate-500">Show fare alerts inside the FlySmart dashboard</p>
              </div>
              <input
                type="checkbox"
                checked={prefs.in_app_enabled}
                onChange={(e) => setPrefs({ ...prefs, in_app_enabled: e.target.checked })}
                className="h-4 w-4 rounded text-blue-600"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 dark:border-navy-700 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">SMTP Email Alerts</p>
                <p className="text-xs text-slate-500">Send price drop &amp; target-reached emails to {user?.email}</p>
              </div>
              <input
                type="checkbox"
                checked={prefs.email_enabled}
                onChange={(e) => setPrefs({ ...prefs, email_enabled: e.target.checked })}
                className="h-4 w-4 rounded text-blue-600"
              />
            </label>

            <div className="rounded-xl border border-slate-200 p-4 dark:border-navy-700 space-y-3">
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Telegram Bot Notifications</p>
                  <p className="text-xs text-slate-500">Instant push messages via FlySmart Telegram Bot</p>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.telegram_enabled}
                  onChange={(e) => setPrefs({ ...prefs, telegram_enabled: e.target.checked })}
                  className="h-4 w-4 rounded text-blue-600"
                />
              </label>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-500">
                  Telegram Chat ID
                </label>
                <div className="relative">
                  <Send className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={prefs.telegram_chat_id}
                    onChange={(e) => setPrefs({ ...prefs, telegram_chat_id: e.target.value })}
                    placeholder="e.g. 123456789 (get via @userinfobot)"
                    className="input-field pl-9"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary">
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>
    </div>
  );
}
