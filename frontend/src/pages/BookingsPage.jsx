import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Calendar, Plane, ArrowRight } from 'lucide-react';
import { bookingsApi } from '../services/api';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { useToast } from '../context/ToastContext';

const STATUS_BADGES = {
  confirmed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  cancelled: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
};

export default function BookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  useEffect(() => {
    bookingsApi
      .list()
      .then((res) => setBookings(res.bookings || []))
      .catch(() => addToast('Failed to fetch your bookings.', 'error'))
      .finally(() => setLoading(false));
  }, [addToast]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">
            My Bookings
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage upcoming journeys, view booking references, and cancel eligible trips.
          </p>
        </div>
        <Link to="/search" className="btn-primary">
          Book a Flight
        </Link>
      </div>

      <div className="mt-6 space-y-4">
        {loading ? (
          <div className="h-40 animate-pulse rounded-2xl bg-slate-200 dark:bg-navy-800" />
        ) : bookings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-navy-700 dark:bg-navy-900">
            <Briefcase className="mx-auto h-10 w-10 text-slate-300" />
            <h3 className="mt-3 font-display text-lg font-bold">No bookings yet</h3>
            <p className="mt-1 text-sm text-slate-500">
              Search flights to book your first itinerary with FlySmart.
            </p>
            <Link to="/search" className="btn-primary mt-5">
              Search Flights
            </Link>
          </div>
        ) : (
          bookings.map((b) => (
            <div
              key={b.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                    {b.booking_reference}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                      STATUS_BADGES[b.booking_status] || STATUS_BADGES.pending
                    }`}
                  >
                    {b.booking_status}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white">
                  <Plane className="h-4 w-4 text-blue-600" />
                  <span>
                    {b.flight_details?.origin} &rarr; {b.flight_details?.destination}
                  </span>
                </div>
                <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Calendar className="h-3.5 w-3.5" />
                  {b.flight_details?.airline} ({b.flight_details?.flight_number}) &middot;{' '}
                  {formatDateTime(b.flight_details?.departure_time)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-4 sm:justify-end">
                <div className="text-right">
                  <p className="font-display text-xl font-extrabold text-navy-900 dark:text-white">
                    {formatCurrency(b.total_amount, b.currency)}
                  </p>
                  <p className="text-xs text-slate-400">Payment: {b.payment_status}</p>
                </div>
                <Link to={`/bookings/${b.id}`} className="btn-secondary">
                  Details <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
