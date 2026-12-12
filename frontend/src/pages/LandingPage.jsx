import { Link, useNavigate } from 'react-router-dom';
import {
  BellRing,
  TrendingDown,
  ShieldCheck,
  Zap,
  PlaneTakeoff,
  Mail,
  Send,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import FlightSearchForm from '../components/FlightSearchForm';
import { POPULAR_DESTINATIONS, TRENDING_DEALS } from '../data/airports';
import { formatCurrency, getFutureDate } from '../utils/formatters';

export default function LandingPage() {
  const navigate = useNavigate();

  const handleQuickRoute = (origin, destination) => {
    const qs = new URLSearchParams({
      origin,
      destination,
      departure_date: getFutureDate(14),
      passengers: '1',
      cabin_class: 'economy',
    });
    navigate(`/search?${qs.toString()}`);
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-blue-900 pb-20 pt-14 text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-sky-400/15 blur-3xl" />

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/15 px-4 py-1.5 text-xs font-semibold text-blue-200 backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5 text-sky-300" />
              Intelligent Flight Search &amp; Real-Time Price Alert Platform
            </span>
            <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Track Smarter.{' '}
              <span className="bg-gradient-to-r from-sky-300 to-blue-400 bg-clip-text text-transparent">
                Never Overpay
              </span>{' '}
              for Flights.
            </h1>
            <p className="mt-4 text-base text-slate-300 sm:text-lg">
              Compare live airline fares via Duffel, monitor ticket price drops 24/7, and receive instant Email &amp; Telegram alerts the moment your target fare hits.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link to="/dashboard" className="btn-primary px-6 py-3">
                <BellRing className="h-4 w-4" /> Set Price Alert
              </Link>
              <Link
                to="/search"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-white hover:bg-white/20 transition-all"
              >
                Search &amp; Compare Fares <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="mt-10 text-slate-900 dark:text-slate-100">
            <FlightSearchForm />
          </div>

          <div className="mt-8 grid grid-cols-2 gap-4 text-center sm:grid-cols-4">
            {[
              { label: 'Automated Fare Checks', value: '24/7' },
              { label: 'Alert Channels', value: 'Email + Telegram' },
              { label: 'Price History', value: 'Live Analytics' },
              { label: 'Duplicate Guard', value: 'Smart Alerts' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 backdrop-blur-sm"
              >
                <p className="font-display text-lg font-bold text-white">{stat.value}</p>
                <p className="text-xs text-blue-200">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Trending Flight Deals */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Live Fare Drops
            </span>
            <h2 className="mt-1 font-display text-2xl font-bold text-navy-900 dark:text-white sm:text-3xl">
              Trending Flight Deals
            </h2>
          </div>
          <Link
            to="/search"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400"
          >
            Explore all routes <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {TRENDING_DEALS.map((deal) => (
            <div
              key={deal.id}
              onClick={() => handleQuickRoute(deal.origin, deal.destination)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && handleQuickRoute(deal.origin, deal.destination)}
              className="group cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:-translate-y-1 hover:border-blue-300 hover:shadow-lg dark:border-navy-800 dark:bg-navy-900 transition-all"
            >
              <div className="flex items-center justify-between">
                <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  -{deal.dropPercent}% Fare Drop
                </span>
                <span className="text-xs font-semibold text-slate-400">{deal.duration}</span>
              </div>

              <div className="mt-4 flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
                <span>{deal.originCity}</span>
                <PlaneTakeoff className="h-4 w-4 text-blue-600" />
                <span>{deal.destinationCity}</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {deal.origin} &rarr; {deal.destination} &middot; {deal.airline} &middot; Non-stop
              </p>

              <div className="mt-5 flex items-baseline justify-between border-t border-slate-100 pt-3 dark:border-navy-800">
                <div>
                  <span className="text-xs text-slate-400 line-through">
                    {formatCurrency(deal.previousPrice, deal.currency)}
                  </span>
                  <p className="font-display text-xl font-extrabold text-blue-600 dark:text-blue-400">
                    {formatCurrency(deal.price, deal.currency)}
                  </p>
                </div>
                <span className="text-xs font-semibold text-blue-600 group-hover:underline dark:text-blue-400">
                  Check Offers &rarr;
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Price Tracking Feature Spotlight */}
      <section className="bg-gradient-to-b from-blue-50/70 to-white py-16 dark:from-navy-900/60 dark:to-navy-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                <BellRing className="h-3.5 w-3.5" /> Core Feature
              </span>
              <h2 className="mt-3 font-display text-3xl font-extrabold text-navy-900 dark:text-white sm:text-4xl">
                Intelligent Price Alert Engine
              </h2>
              <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
                Set your target ticket price for any route—like Chennai (MAA) to New Delhi (DEL) at ₹5,000—and let FlySmart&apos;s background scheduler monitor fares automatically.
              </p>

              <div className="mt-6 space-y-4">
                {[
                  {
                    icon: TrendingDown,
                    title: 'Automated Price History & Trend Analytics',
                    desc: 'Every scheduled observation is logged in MongoDB so you can inspect historical fare curves before booking.',
                  },
                  {
                    icon: Send,
                    title: 'Instant Telegram Bot Alerts',
                    desc: 'Receive sub-second fare drop and target-reached alerts directly in your Telegram chat.',
                  },
                  {
                    icon: Mail,
                    title: 'Smart Deduplicated Email & Web Notifications',
                    desc: 'No spam—notifications trigger on significant price drops, increases, or target matches.',
                  },
                ].map((item) => (
                  <div key={item.title} className="flex gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                      <item.icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-slate-900 dark:text-white">{item.title}</h3>
                      <p className="text-sm text-slate-500 dark:text-slate-400">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/dashboard" className="btn-primary">
                  Open Price Alert Dashboard
                </Link>
                <Link to="/search" className="btn-secondary">
                  Search &amp; Track a Route
                </Link>
              </div>
            </div>

            {/* Mock Preview Card of Price Alert */}
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-navy-800">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                    Active Alert Example
                  </span>
                  <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    Chennai (MAA) &rarr; Delhi (DEL)
                  </h3>
                </div>
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                  Target Reached
                </span>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-800">
                  <p className="text-xs text-slate-500">Previous</p>
                  <p className="font-display text-lg font-bold text-slate-700 line-through dark:text-slate-300">
                    ₹6,500
                  </p>
                </div>
                <div className="rounded-xl bg-blue-50 p-3 dark:bg-blue-950/60">
                  <p className="text-xs text-blue-600 dark:text-blue-300">Current Fare</p>
                  <p className="font-display text-lg font-extrabold text-blue-700 dark:text-blue-300">
                    ₹4,900
                  </p>
                </div>
                <div className="rounded-xl bg-emerald-50 p-3 dark:bg-emerald-950/60">
                  <p className="text-xs text-emerald-600 dark:text-emerald-300">Your Target</p>
                  <p className="font-display text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                    ₹5,000
                  </p>
                </div>
              </div>

              <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                <p className="font-semibold">Notification Dispatched:</p>
                <p className="mt-1 text-xs leading-relaxed">
                  &ldquo;Good news! Your Chennai to Delhi flight price has dropped from ₹6,500 to ₹4,900. You could save ₹1,600.&rdquo;
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-blue-500" /> Duplicate notification guard
                </span>
                <span className="flex items-center gap-1.5">
                  <Zap className="h-4 w-4 text-amber-500" /> Checked every 15m
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Popular Destinations */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Explore Destinations
          </span>
          <h2 className="mt-1 font-display text-2xl font-bold text-navy-900 dark:text-white sm:text-3xl">
            Popular Routes on FlySmart
          </h2>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {POPULAR_DESTINATIONS.map((dest) => (
            <button
              key={dest.id}
              type="button"
              onClick={() => handleQuickRoute(dest.origin, dest.destination)}
              className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition-all hover:-translate-y-1 hover:shadow-lg dark:border-navy-800 dark:bg-navy-900"
            >
              <div className="aspect-[16/10] w-full overflow-hidden bg-slate-200 dark:bg-navy-800">
                <img
                  src={dest.image}
                  alt={dest.city}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </div>
              <div className="p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {dest.city}
                  </h3>
                  <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                    {dest.origin}&rarr;{dest.destination}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{dest.tagline}</p>
                <p className="mt-3 text-sm font-bold text-navy-900 dark:text-blue-300">
                  From {formatCurrency(dest.typicalPrice, dest.currency)}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
