import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BellPlus,
  CheckCircle2,
  Clock,
  Luggage,
  Plane,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { flightsApi } from '../services/api';
import { formatCurrency, formatDateTime, formatDuration, formatTime } from '../utils/formatters';
import { useToast } from '../context/ToastContext';
import PriceAlertModal from '../components/PriceAlertModal';

export default function FlightDetailsPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [flight, setFlight] = useState(location.state?.flight || null);
  const [loading, setLoading] = useState(!location.state?.flight);
  const [revalidating, setRevalidating] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    flightsApi
      .getDetails(id)
      .then((res) => {
        if (res?.offer) setFlight(res.offer);
      })
      .catch((err) => {
        if (!flight) {
          addToast(err.response?.data?.error || 'Could not load flight details.', 'error');
        }
      })
      .finally(() => setLoading(false));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleContinueToBooking = async () => {
    if (!flight) return;
    setRevalidating(true);
    try {
      const res = await flightsApi.revalidate({
        provider_offer_id: flight.provider_offer_id,
      });
      if (!res.valid) {
        addToast('This offer has expired or is no longer available. Please search again.', 'warning');
        return;
      }
      const latestOffer = res.offer || flight;
      if (res.price_changed) {
        addToast(
          `Fare updated during revalidation to ${formatCurrency(latestOffer.price, latestOffer.currency)}.`,
          'info'
        );
      }
      navigate(`/book/${encodeURIComponent(latestOffer.provider_offer_id)}`, {
        state: { flight: latestOffer },
      });
    } catch (err) {
      addToast(err.response?.data?.error || 'Offer revalidation failed.', 'error');
    } finally {
      setRevalidating(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="animate-pulse space-y-4 rounded-2xl border border-slate-200 bg-white p-8 dark:border-navy-800 dark:bg-navy-900">
          <div className="h-6 w-1/3 rounded bg-slate-200 dark:bg-navy-700" />
          <div className="h-32 rounded-xl bg-slate-100 dark:bg-navy-800" />
          <div className="h-24 rounded-xl bg-slate-100 dark:bg-navy-800" />
        </div>
      </div>
    );
  }

  if (!flight) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h2 className="font-display text-2xl font-bold">Flight Offer Not Found</h2>
        <p className="mt-2 text-sm text-slate-500">
          The selected offer may have expired. Run a fresh flight search to retrieve live fares.
        </p>
        <button type="button" onClick={() => navigate('/search')} className="btn-primary mt-6">
          Back to Flight Search
        </button>
      </div>
    );
  }

  const segments = flight.itinerary?.segments || [
    {
      flight_number: flight.flight_number,
      airline: flight.airline,
      origin: flight.origin,
      destination: flight.destination,
      departure_time: flight.departure_time,
      arrival_time: flight.arrival_time,
      duration_minutes: flight.duration_minutes,
      aircraft: flight.aircraft || 'Airbus A320neo',
    },
  ];

  const baseFare = flight.fare_breakdown?.base_amount ?? Math.round(Number(flight.price) * 0.82);
  const taxes = flight.fare_breakdown?.tax_amount ?? Math.round(Number(flight.price) - baseFare);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-blue-600 dark:text-slate-300"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Results
      </button>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Itinerary Column */}
        <div className="space-y-6 lg:col-span-8">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-navy-800 dark:bg-navy-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-navy-800">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-blue-600">
                  Flight Itinerary
                </span>
                <h1 className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">
                  {flight.origin} &rarr; {flight.destination}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {flight.airline} &middot; {flight.flight_number} &middot;{' '}
                  <span className="capitalize">{flight.cabin_class?.replace('_', ' ')}</span>
                </p>
              </div>
              {flight.offer_expiry && (
                <div className="rounded-xl bg-slate-100 px-3 py-2 text-right dark:bg-navy-800">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">Offer Valid Until</p>
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {formatDateTime(flight.offer_expiry)}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-5 space-y-5">
              {segments.map((seg, idx) => (
                <div
                  key={`${seg.flight_number}-${idx}`}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-4 dark:border-navy-800 dark:bg-navy-800/60"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Segment {idx + 1}: {seg.airline || flight.airline} ({seg.flight_number})
                    </span>
                    <span>{seg.aircraft || 'Narrowbody Jet'}</span>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-display text-xl font-bold text-slate-900 dark:text-white">
                        {formatTime(seg.departure_time)}
                      </p>
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {seg.origin}
                      </p>
                      <p className="text-[11px] text-slate-400">{formatDateTime(seg.departure_time)}</p>
                    </div>

                    <div className="flex flex-1 flex-col items-center">
                      <span className="flex items-center gap-1 text-xs text-slate-500">
                        <Clock className="h-3.5 w-3.5" /> {formatDuration(seg.duration_minutes)}
                      </span>
                      <div className="my-1.5 flex w-full items-center">
                        <div className="h-[2px] w-full bg-blue-200 dark:bg-navy-600" />
                        <Plane className="mx-2 h-4 w-4 text-blue-600" />
                        <div className="h-[2px] w-full bg-blue-200 dark:bg-navy-600" />
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="font-display text-xl font-bold text-slate-900 dark:text-white">
                        {formatTime(seg.arrival_time)}
                      </p>
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {seg.destination}
                      </p>
                      <p className="text-[11px] text-slate-400">{formatDateTime(seg.arrival_time)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Baggage & Conditions */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-navy-800 dark:bg-navy-900">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                <Luggage className="h-4 w-4 text-blue-600" /> Baggage Allowance
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {flight.baggage || 'Cabin bag: 7 kg (1 piece) & Checked bag: 15 kg (1 piece)'}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-navy-800 dark:bg-navy-900">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                <ShieldAlert className="h-4 w-4 text-blue-600" /> Cancellation &amp; Refund Policy
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {flight.conditions?.refund_policy ||
                  'Refundable with carrier cancellation fee prior to departure, subject to provider rules.'}
              </p>
            </div>
          </div>
        </div>

        {/* Fare Summary Sidebar */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-navy-800 dark:bg-navy-900">
            <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white">
              Fare Breakdown
            </h2>

            <div className="mt-4 space-y-2.5 border-b border-slate-100 pb-4 text-sm dark:border-navy-800">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Base Fare</span>
                <span>{formatCurrency(baseFare, flight.currency)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Taxes &amp; Carrier Fees</span>
                <span>{formatCurrency(taxes, flight.currency)}</span>
              </div>
            </div>

            <div className="mt-4 flex items-baseline justify-between">
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Total Fare</span>
              <span className="font-display text-2xl font-extrabold text-blue-600 dark:text-blue-400">
                {formatCurrency(flight.price, flight.currency)}
              </span>
            </div>

            <div className="mt-4 flex items-start gap-2 rounded-xl bg-blue-50 p-3 text-xs text-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
              <span>
                FlySmart revalidates live offer availability &amp; fare before initiating booking.
              </span>
            </div>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={handleContinueToBooking}
                disabled={revalidating}
                className="btn-primary w-full py-3"
              >
                {revalidating ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" /> Revalidating Offer...
                  </>
                ) : (
                  'Continue to Booking'
                )}
              </button>

              <button
                type="button"
                onClick={() => setAlertOpen(true)}
                className="btn-secondary w-full py-2.5"
              >
                <BellPlus className="h-4 w-4 text-blue-600" /> Track This Flight Price
              </button>
            </div>
          </div>
        </aside>
      </div>

      <PriceAlertModal
        isOpen={alertOpen}
        onClose={() => setAlertOpen(false)}
        flight={flight}
      />
    </div>
  );
}
