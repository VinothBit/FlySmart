import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, CreditCard, Lock, ShieldCheck, User } from 'lucide-react';
import { bookingsApi, flightsApi, paymentsApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatCurrency, formatDateTime } from '../utils/formatters';

export default function BookingPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addToast } = useToast();

  const [flight, setFlight] = useState(location.state?.flight || null);
  const [loading, setLoading] = useState(!location.state?.flight);

  const [passenger, setPassenger] = useState({
    title: 'mr',
    given_name: user?.name?.split(' ')[0] || '',
    family_name: user?.name?.split(' ').slice(1).join(' ') || '',
    born_on: '1996-05-15',
    gender: 'm',
    email: user?.email || '',
    phone_number: user?.phone || '+919876543210',
  });

  const [paymentMethod, setPaymentMethod] = useState('upi');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  useEffect(() => {
    if (!flight && id) {
      flightsApi
        .getDetails(id)
        .then((res) => setFlight(res.offer))
        .catch(() => addToast('Offer unavailable. Please search again.', 'error'))
        .finally(() => setLoading(false));
    }
  }, [id, flight, addToast]);

  const handleConfirmAndPay = async (e) => {
    e.preventDefault();
    if (!flight) return;

    setSubmitting(true);
    try {
      // 1. Revalidate offer freshness before payment
      const reval = await flightsApi.revalidate({
        provider_offer_id: flight.provider_offer_id,
      });
      if (!reval.valid) {
        addToast('This flight offer expired. Please select a new flight.', 'error');
        setSubmitting(false);
        return;
      }

      const activeOffer = reval.offer || flight;

      // 2. Create Razorpay payment order
      const paymentOrder = await paymentsApi.createOrder({
        amount: activeOffer.price,
        currency: activeOffer.currency || 'INR',
        offer_id: activeOffer.provider_offer_id,
      });

      // 3. Complete payment verification (real Razorpay modal if loaded + configured, else dev test mode)
      let paymentVerificationPayload;
      if (paymentOrder.mode === 'razorpay' && window.Razorpay && paymentOrder.key_id) {
        paymentVerificationPayload = await new Promise((resolve, reject) => {
          const rzp = new window.Razorpay({
            key: paymentOrder.key_id,
            amount: paymentOrder.amount_subunits,
            currency: paymentOrder.currency,
            name: 'FlySmart',
            description: `${activeOffer.origin} to ${activeOffer.destination}`,
            order_id: paymentOrder.order_id,
            handler: (response) => resolve(response),
            prefill: {
              name: `${passenger.given_name} ${passenger.family_name}`.trim(),
              email: passenger.email,
              contact: passenger.phone_number,
            },
            modal: {
              ondismiss: () => reject(new Error('Payment cancelled by user')),
            },
          });
          rzp.open();
        });
      } else {
        // Clearly labeled development/sandbox payment confirmation
        paymentVerificationPayload = {
          razorpay_order_id: paymentOrder.order_id,
          razorpay_payment_id: `pay_mock_${Date.now()}`,
          razorpay_signature: 'mock_signature',
          mode: 'mock',
        };
      }

      const verified = await paymentsApi.verify(paymentVerificationPayload);
      if (!verified.verified) {
        addToast('Payment verification failed. Booking was not confirmed.', 'error');
        setSubmitting(false);
        return;
      }

      // 4. Create booking with flight provider only after payment is verified
      const bookingRes = await bookingsApi.create({
        provider_offer_id: activeOffer.provider_offer_id,
        flight_details: activeOffer,
        passenger_details: [passenger],
        payment_id: verified.payment_id,
        payment_order_id: paymentOrder.order_id,
      });

      if (bookingRes.booking?.booking_status !== 'confirmed') {
        addToast(
          bookingRes.message || 'Booking is pending provider confirmation.',
          'warning'
        );
      } else {
        addToast('Booking confirmed by provider!', 'success');
      }
      setConfirmedBooking(bookingRes.booking);
    } catch (err) {
      addToast(
        err.response?.data?.error || err.message || 'Booking could not be completed.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="h-48 animate-pulse rounded-2xl bg-slate-200 dark:bg-navy-800" />
      </div>
    );
  }

  if (confirmedBooking) {
    const isConfirmed = confirmedBooking.booking_status === 'confirmed';
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="glass-card rounded-2xl p-8 text-center">
          <div
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
              isConfirmed
                ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400'
                : 'bg-amber-100 text-amber-600'
            }`}
          >
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-navy-900 dark:text-white">
            {isConfirmed ? 'Flight Booking Confirmed!' : 'Booking Submitted (Pending Provider)'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Booking Reference:{' '}
            <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
              {confirmedBooking.booking_reference}
            </span>
          </p>

          <div className="mt-6 rounded-xl bg-slate-50 p-4 text-left text-sm dark:bg-navy-800">
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Route</span>
              <span className="font-semibold">
                {confirmedBooking.flight_details?.origin} &rarr;{' '}
                {confirmedBooking.flight_details?.destination}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Provider Order ID</span>
              <span className="font-mono text-xs">{confirmedBooking.provider_order_id}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Total Paid</span>
              <span className="font-bold">
                {formatCurrency(confirmedBooking.total_amount, confirmedBooking.currency)}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Status</span>
              <span className="font-semibold uppercase text-emerald-600">
                {confirmedBooking.booking_status}
              </span>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate(`/bookings/${confirmedBooking.id}`)}
              className="btn-primary"
            >
              View Booking Details
            </button>
            <button type="button" onClick={() => navigate('/bookings')} className="btn-secondary">
              My Bookings
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!flight) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-slate-600">No flight offer selected.</p>
        <button type="button" onClick={() => navigate('/search')} className="btn-primary mt-4">
          Search Flights
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">
        Complete Your Booking
      </h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Enter passenger details exactly as shown on government-issued photo ID.
      </p>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleConfirmAndPay}
          className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-navy-800 dark:bg-navy-900 lg:col-span-8"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-navy-800">
            <User className="h-5 w-5 text-blue-600" />
            <h2 className="font-display text-lg font-bold">Primary Passenger Details</h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Title</label>
              <select
                value={passenger.title}
                onChange={(e) => setPassenger({ ...passenger, title: e.target.value })}
                className="input-field"
              >
                <option value="mr">Mr</option>
                <option value="ms">Ms</option>
                <option value="mrs">Mrs</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">First Name</label>
              <input
                type="text"
                value={passenger.given_name}
                onChange={(e) => setPassenger({ ...passenger, given_name: e.target.value })}
                className="input-field"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Last Name</label>
              <input
                type="text"
                value={passenger.family_name}
                onChange={(e) => setPassenger({ ...passenger, family_name: e.target.value })}
                className="input-field"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Date of Birth</label>
              <input
                type="date"
                value={passenger.born_on}
                onChange={(e) => setPassenger({ ...passenger, born_on: e.target.value })}
                className="input-field"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Gender</label>
              <select
                value={passenger.gender}
                onChange={(e) => setPassenger({ ...passenger, gender: e.target.value })}
                className="input-field"
              >
                <option value="m">Male</option>
                <option value="f">Female</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Contact Email</label>
              <input
                type="email"
                value={passenger.email}
                onChange={(e) => setPassenger({ ...passenger, email: e.target.value })}
                className="input-field"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Phone Number</label>
              <input
                type="tel"
                value={passenger.phone_number}
                onChange={(e) => setPassenger({ ...passenger, phone_number: e.target.value })}
                className="input-field"
                required
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/70 p-4 dark:border-blue-900 dark:bg-blue-950/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-blue-900 dark:text-blue-200">
                <ShieldCheck className="h-4 w-4 text-blue-600" /> Payment Method
              </p>
              <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-blue-700 dark:bg-blue-900 dark:text-blue-200">
                Razorpay / Sandbox Ready
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'upi', label: 'UPI / QR' },
                { key: 'card', label: 'Card' },
                { key: 'netbanking', label: 'NetBanking' },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setPaymentMethod(m.key)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                    paymentMethod === m.key
                      ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <p className="text-xs text-blue-900/80 dark:text-blue-200/80">
              {import.meta.env.VITE_RAZORPAY_KEY_ID
                ? 'Razorpay Checkout will open to authorize your payment.'
                : 'Test Sandbox Mode: Uses Razorpay mock verification when live Razorpay keys are not configured. Offer is revalidated before provider confirmation.'}
            </p>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full py-3.5 text-base">
            <CreditCard className="h-5 w-5" />
            {submitting
              ? 'Processing Revalidation & Payment...'
              : `Pay ${formatCurrency(flight.price, flight.currency)} & Confirm`}
          </button>
        </form>

        <aside className="lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-navy-800 dark:bg-navy-900">
            <h3 className="font-display text-lg font-bold text-navy-900 dark:text-white">
              Booking Summary
            </h3>
            <div className="mt-4 space-y-2 text-sm">
              <p className="font-bold text-slate-900 dark:text-white">
                {flight.origin} &rarr; {flight.destination}
              </p>
              <p className="text-xs text-slate-500">
                {flight.airline} &middot; {flight.flight_number}
              </p>
              <p className="text-xs text-slate-500">
                Departure: {formatDateTime(flight.departure_time)}
              </p>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4 dark:border-navy-800">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-semibold">Total Payable</span>
                <span className="font-display text-2xl font-extrabold text-blue-600 dark:text-blue-400">
                  {formatCurrency(flight.price, flight.currency)}
                </span>
              </div>
              <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400">
                <Lock className="h-3.5 w-3.5" /> Encrypted checkout
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
