import { Link } from 'react-router-dom';
import { BellPlus, Clock, Luggage, Plane, ArrowRight } from 'lucide-react';
import { formatCurrency, formatDuration, formatTime } from '../utils/formatters';

export default function FlightCard({ flight, onTrackPrice, searchQuery = '' }) {
  const stopsLabel =
    flight.stops === 0 ? 'Non-stop' : `${flight.stops} ${flight.stops === 1 ? 'stop' : 'stops'}`;

  return (
    <div className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md dark:border-navy-800 dark:bg-navy-900 dark:hover:border-blue-700 transition-all">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Airline Info */}
        <div className="flex items-center gap-3.5 min-w-[180px]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-50 to-slate-100 font-display text-sm font-bold text-blue-700 ring-1 ring-slate-200 dark:from-navy-800 dark:to-navy-700 dark:text-blue-300 dark:ring-navy-600">
            {flight.airline_logo_url ? (
              <img
                src={flight.airline_logo_url}
                alt={flight.airline}
                className="h-8 w-8 object-contain"
              />
            ) : (
              flight.airline_code || flight.airline?.slice(0, 2).toUpperCase()
            )}
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white">{flight.airline}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {flight.flight_number} &middot; <span className="capitalize">{flight.cabin_class?.replace('_', ' ')}</span>
            </p>
            {flight.is_mock && (
              <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                Dev Mock Offer
              </span>
            )}
          </div>
        </div>

        {/* Route Timeline */}
        <div className="flex flex-1 items-center justify-between gap-4 sm:px-4">
          <div className="text-left">
            <p className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {formatTime(flight.departure_time)}
            </p>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{flight.origin}</p>
          </div>

          <div className="flex flex-1 flex-col items-center px-2">
            <span className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Clock className="h-3 w-3" />
              {formatDuration(flight.duration_minutes)}
            </span>
            <div className="relative my-1.5 flex w-full items-center">
              <div className="h-[2px] w-full bg-slate-200 dark:bg-navy-700" />
              <Plane className="mx-1 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
              <div className="h-[2px] w-full bg-slate-200 dark:bg-navy-700" />
            </div>
            <span
              className={`text-xs font-semibold ${
                flight.stops === 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {stopsLabel}
            </span>
          </div>

          <div className="text-right">
            <p className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {formatTime(flight.arrival_time)}
            </p>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{flight.destination}</p>
          </div>
        </div>

        {/* Baggage & Price Actions */}
        <div className="flex flex-row items-center justify-between gap-4 border-t border-slate-100 pt-3 dark:border-navy-800 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
          <div className="lg:text-right">
            <p className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">
              {formatCurrency(flight.price, flight.currency)}
            </p>
            <p className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 lg:justify-end">
              <Luggage className="h-3.5 w-3.5 text-blue-500" />
              {flight.baggage || 'Cabin 7kg + Check-in 15kg'}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Link
              to={`/flights/${encodeURIComponent(flight.provider_offer_id)}${searchQuery ? `?${searchQuery}` : ''}`}
              state={{ flight }}
              className="btn-primary py-2 text-xs"
            >
              Select
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            {onTrackPrice && (
              <button
                type="button"
                onClick={() => onTrackPrice(flight)}
                className="btn-secondary py-1.5 text-xs"
              >
                <BellPlus className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                Track Price
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
