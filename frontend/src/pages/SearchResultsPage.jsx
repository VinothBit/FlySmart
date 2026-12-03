import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Filter, SlidersHorizontal, Plane, AlertTriangle, BellPlus } from 'lucide-react';
import FlightSearchForm from '../components/FlightSearchForm';
import FlightCard from '../components/FlightCard';
import FlightSkeleton from '../components/FlightSkeleton';
import PriceAlertModal from '../components/PriceAlertModal';
import { flightsApi } from '../services/api';
import { formatCurrency, getFutureDate } from '../utils/formatters';
import { useToast } from '../context/ToastContext';

export default function SearchResultsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { addToast } = useToast();

  const initialQuery = {
    origin: searchParams.get('origin') || 'MAA',
    destination: searchParams.get('destination') || 'DEL',
    departureDate: searchParams.get('departure_date') || getFutureDate(14),
    returnDate: searchParams.get('return_date') || '',
    passengers: Number(searchParams.get('passengers') || 1),
    cabinClass: searchParams.get('cabin_class') || 'economy',
  };

  const [flights, setFlights] = useState([]);
  const [dataMode, setDataMode] = useState('auto');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters & Sorting
  const [sortBy, setSortBy] = useState('cheapest'); // cheapest | fastest | earliest
  const [directOnly, setDirectOnly] = useState(false);
  const [selectedAirlines, setSelectedAirlines] = useState([]);
  const [maxPrice, setMaxPrice] = useState(100000);

  // Price Alert Modal
  const [alertModalFlight, setAlertModalFlight] = useState(null);

  const runSearch = useCallback(
    async (params) => {
      setLoading(true);
      setError('');
      try {
        const data = await flightsApi.search(params);
        const list = data.offers || [];
        setFlights(list);
        setDataMode(data.mode || 'mock');
        if (list.length > 0) {
          const highest = Math.max(...list.map((f) => Number(f.price)));
          setMaxPrice(Math.ceil(highest));
        }
        setSelectedAirlines([]);
      } catch (err) {
        const msg = err.response?.data?.error || 'Unable to fetch flights right now.';
        setError(msg);
        addToast(msg, 'error');
      } finally {
        setLoading(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    runSearch({
      origin: initialQuery.origin,
      destination: initialQuery.destination,
      departure_date: initialQuery.departureDate,
      return_date: initialQuery.returnDate || null,
      passengers: initialQuery.passengers,
      cabin_class: initialQuery.cabinClass,
    });
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFormSearch = (params) => {
    const qs = new URLSearchParams({
      origin: params.origin,
      destination: params.destination,
      departure_date: params.departure_date,
      passengers: String(params.passengers),
      cabin_class: params.cabin_class,
    });
    if (params.return_date) qs.set('return_date', params.return_date);
    setSearchParams(qs);
  };

  const availableAirlines = useMemo(() => {
    const set = new Set(flights.map((f) => f.airline));
    return Array.from(set);
  }, [flights]);

  const priceBounds = useMemo(() => {
    if (flights.length === 0) return { min: 0, max: 50000 };
    const prices = flights.map((f) => Number(f.price));
    return { min: Math.floor(Math.min(...prices)), max: Math.ceil(Math.max(...prices)) };
  }, [flights]);

  const filteredFlights = useMemo(() => {
    let list = flights.filter((f) => {
      if (directOnly && f.stops > 0) return false;
      if (selectedAirlines.length > 0 && !selectedAirlines.includes(f.airline)) return false;
      if (Number(f.price) > maxPrice) return false;
      return true;
    });

    list = [...list].sort((a, b) => {
      if (sortBy === 'cheapest') return Number(a.price) - Number(b.price);
      if (sortBy === 'fastest') return (a.duration_minutes || 9999) - (b.duration_minutes || 9999);
      if (sortBy === 'earliest') {
        return new Date(a.departure_time).getTime() - new Date(b.departure_time).getTime();
      }
      return 0;
    });
    return list;
  }, [flights, directOnly, selectedAirlines, maxPrice, sortBy]);

  const toggleAirline = (airline) => {
    setSelectedAirlines((prev) =>
      prev.includes(airline) ? prev.filter((a) => a !== airline) : [...prev, airline]
    );
  };

  const cheapestOffer = filteredFlights[0] || flights[0];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <FlightSearchForm initialValues={initialQuery} onSearch={handleFormSearch} compact />

      {dataMode === 'mock' && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>Development Mock Mode:</strong> Displaying simulated flight offers because live Duffel API credentials are not configured. Configure <code>DUFFEL_API_TOKEN</code> on the backend for live airline inventory.
            </span>
          </div>
        </div>
      )}

      <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Filters Sidebar */}
        <aside className="lg:col-span-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-navy-800">
              <span className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                <SlidersHorizontal className="h-4 w-4 text-blue-600" /> Filters
              </span>
              <button
                type="button"
                onClick={() => {
                  setDirectOnly(false);
                  setSelectedAirlines([]);
                  setMaxPrice(priceBounds.max);
                }}
                className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Reset
              </button>
            </div>

            <div className="mt-4 space-y-5">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Stops</h4>
                <label className="mt-2.5 flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={directOnly}
                    onChange={(e) => setDirectOnly(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  Direct flights only
                </label>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Max Price
                  </h4>
                  <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
                    {formatCurrency(maxPrice, cheapestOffer?.currency || 'INR')}
                  </span>
                </div>
                <input
                  type="range"
                  min={priceBounds.min}
                  max={priceBounds.max || 50000}
                  step={100}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="mt-2 w-full accent-blue-600"
                />
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Airlines
                </h4>
                <div className="mt-2.5 space-y-2">
                  {availableAirlines.length === 0 ? (
                    <p className="text-xs text-slate-400">No airlines loaded</p>
                  ) : (
                    availableAirlines.map((airline) => (
                      <label
                        key={airline}
                        className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selectedAirlines.includes(airline)}
                          onChange={() => toggleAirline(airline)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        {airline}
                      </label>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Track Route CTA */}
          <div className="mt-4 rounded-2xl bg-gradient-to-br from-blue-600 to-navy-800 p-5 text-white shadow-md">
            <h4 className="font-display text-base font-bold">Waiting for a lower fare?</h4>
            <p className="mt-1 text-xs text-blue-100">
              Track {initialQuery.origin} &rarr; {initialQuery.destination} and get notified when the ticket drops below your target.
            </p>
            <button
              type="button"
              onClick={() =>
                setAlertModalFlight({
                  origin: initialQuery.origin,
                  destination: initialQuery.destination,
                  departure_date: initialQuery.departureDate,
                  price: cheapestOffer?.price || 6500,
                  currency: cheapestOffer?.currency || 'INR',
                })
              }
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"
            >
              <BellPlus className="h-4 w-4" /> Set Price Alert
            </button>
          </div>
        </aside>

        {/* Results Column */}
        <section className="lg:col-span-9">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-navy-800 dark:bg-navy-900">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <Filter className="h-4 w-4 text-blue-600" />
              <span>
                {loading
                  ? 'Searching offers...'
                  : `${filteredFlights.length} flight${filteredFlights.length === 1 ? '' : 's'} found`}
              </span>
            </div>

            <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-navy-800">
              {[
                { key: 'cheapest', label: 'Cheapest' },
                { key: 'fastest', label: 'Fastest' },
                { key: 'earliest', label: 'Earliest' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setSortBy(tab.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                    sortBy === tab.key
                      ? 'bg-white text-blue-600 shadow-sm dark:bg-navy-900 dark:text-blue-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <FlightSkeleton count={4} />
          ) : error ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center dark:border-rose-900 dark:bg-rose-950/40">
              <p className="font-semibold text-rose-800 dark:text-rose-200">{error}</p>
              <button
                type="button"
                onClick={() => handleFormSearch({ ...initialQuery, departure_date: initialQuery.departureDate, cabin_class: initialQuery.cabinClass })}
                className="btn-primary mt-4"
              >
                Retry Search
              </button>
            </div>
          ) : filteredFlights.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-navy-700 dark:bg-navy-900">
              <Plane className="mx-auto h-10 w-10 text-slate-300 dark:text-navy-600" />
              <h3 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
                No flights match your filters
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Try relaxing the stop or price range filter, or search another date.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredFlights.map((flight) => (
                <FlightCard
                  key={flight.provider_offer_id}
                  flight={flight}
                  searchQuery={searchParams.toString()}
                  onTrackPrice={(f) => setAlertModalFlight(f)}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <PriceAlertModal
        isOpen={Boolean(alertModalFlight)}
        onClose={() => setAlertModalFlight(null)}
        flight={alertModalFlight}
      />
    </div>
  );
}
