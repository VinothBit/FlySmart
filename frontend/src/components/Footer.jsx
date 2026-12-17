import { Link } from 'react-router-dom';
import { Plane, TrendingDown, BellRing, Mail } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white dark:border-navy-800 dark:bg-navy-950">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="space-y-3">
            <Link to="/" className="flex items-center gap-2">
              <img
                src="/flysmart-logo.png"
                alt="FlySmart logo"
                className="h-9 w-9 rounded-xl object-cover shadow-sm"
              />
              <span className="font-display text-lg font-extrabold text-navy-900 dark:text-white">
                Fly<span className="text-blue-600 dark:text-blue-400">Smart</span>
              </span>
            </Link>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Intelligent flight fare monitoring, price history analytics, and real-time drop alerts via Email, Telegram, and Web.
            </p>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Platform</h4>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <li><Link to="/" className="hover:text-blue-600">Set Price Alert</Link></li>
              <li><Link to="/dashboard" className="hover:text-blue-600">Price Alert Dashboard</Link></li>
              <li><Link to="/profile" className="hover:text-blue-600">Notification Settings</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Integrations</h4>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex items-center gap-2"><Plane className="h-3.5 w-3.5 text-blue-500" /> Duffel Air API</li>
              <li className="flex items-center gap-2"><BellRing className="h-3.5 w-3.5 text-blue-500" /> Telegram Bot Alerts</li>
              <li className="flex items-center gap-2"><Mail className="h-3.5 w-3.5 text-blue-500" /> SMTP Email Digest</li>
              <li className="flex items-center gap-2"><TrendingDown className="h-3.5 w-3.5 text-blue-500" /> Price History Analytics</li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Account & Support</h4>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <li><Link to="/login" className="hover:text-blue-600">Sign In</Link></li>
              <li><Link to="/admin/login" className="hover:text-blue-600">Admin Portal</Link></li>
              <li><Link to="/register" className="hover:text-blue-600">Create Account</Link></li>
              <li><Link to="/forgot-password" className="hover:text-blue-600">Forgot Password</Link></li>
              <li className="text-xs text-slate-400 pt-1">24/7 Automated Price Monitoring</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-slate-100 pt-6 text-xs text-slate-400 dark:border-navy-800 sm:flex-row">
          <p>&copy; {new Date().getFullYear()} FlySmart Platform. All rights reserved.</p>
          <p>Built with React, Tailwind CSS, Python Flask &amp; MongoDB.</p>
        </div>
      </div>
    </footer>
  );
}
