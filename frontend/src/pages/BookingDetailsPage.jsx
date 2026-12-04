import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Plane } from 'lucide-react';
import { bookingsApi } from '../services/api';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { useToast } from '../context/ToastContext';

export default function BookingDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    bookingsApi
      .getById(id)
      .then((res) => setBooking(res.booking))
      .catch(() => addToast('Booking not found.', 'error'))
      .finally(() => setLoading(false));
  }, [id, addToast]);

  const handleCancel = async () => {
    if (!booking) return;
    setCancelling(true);
    try {
      const res = await bookingsApi.cancel({ booking_id: booking.id });
      setBooking(res.booking);
      addToast('Booking cancelled with provider.', 'info');
    } catch (err) {
      addToast(err.response?.data?.error || 'Could not cancel booking.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="h-56 animate-pulse rounded-2xl bg-slate-200 dark:bg-navy-800" />
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="font-semibold">Booking not found.</p>
        <button type="button" onClick={() => navigate('/bookings')} className="btn-primary mt-4">
          Back to Bookings
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={() => navigate('/bookings')}
        className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-blue-600 dark:text-slate-300"
      >
        <ArrowLeft className="h-4 w-4" /> Back to My Bookings
      </button>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-navy-800 dark:bg-navy-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-navy-800">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Booking Reference
            </p>
            <h1 className="font-display text-2xl font-extrabold text-blue-600 dark:text-blue-400">
              {booking.booking_reference || 'Not Issued'}
            </h1>
          </div>
          <div className="text-right">
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                booking.booking_status === 'confirmed'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                  : booking.booking_status === 'failed'
                    ? 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                    : 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
              }`}
            >
              {booking.booking_status}
            </span>
            <p className="mt-1 text-xs text-slate-400">
              Provider Order: {booking.provider_order_id || 'None'}
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <Plane className="h-4 w-4 text-blue-600" /> Flight Information
            </h2>
            <div className="rounded-xl bg-slate-50 p-4 text-sm dark:bg-navy-800 space-y-1.5">
              <p className="font-bold">
                {booking.flight_details?.origin} &rarr; {booking.flight_details?.destination}
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                {booking.flight_details?.airline} ({booking.flight_details?.flight_number})
              </p>
              <p className="text-xs text-slate-500">
                Departure: {formatDateTime(booking.flight_details?.departure_time)}
              </p>
              <p className="text-xs text-slate-500">
                Arrival: {formatDateTime(booking.flight_details?.arrival_time)}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-base font-bold">Passengers &amp; Payment</h2>
            <div className="rounded-xl bg-slate-50 p-4 text-sm dark:bg-navy-800 space-y-2">
              {(booking.passenger_details || []).map((p, i) => (
                <div key={i} className="border-b border-slate-200 pb-2 last:border-0 last:pb-0 dark:border-navy-700">
                  <p className="font-semibold">
                    {p.title?.toUpperCase()} {p.given_name} {p.family_name}
                  </p>
                  <p className="text-xs text-slate-500">{p.email} &middot; {p.phone_number}</p>
                </div>
              ))}
              <div className="flex justify-between pt-2 font-bold">
                <span>Total Paid ({booking.payment_status})</span>
                <span>{formatCurrency(booking.total_amount, booking.currency)}</span>
              </div>
            </div>
          </div>
        </div>

        {booking.booking_status === 'confirmed' && (
          <div className="mt-6 flex justify-end border-t border-slate-100 pt-4 dark:border-navy-800">
            <button
              type="button"
              onClick={handleCancel}
              disabled={cancelling}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
            >
              <Ban className="h-4 w-4" />
              {cancelling ? 'Cancelling...' : 'Cancel Booking'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
