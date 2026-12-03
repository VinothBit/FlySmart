import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Calendar, Search, Users, Briefcase } from 'lucide-react';
import AirportAutocomplete from './AirportAutocomplete';
import { getFutureDate } from '../utils/formatters';

export default function FlightSearchForm({ initialValues = {}, onSearch, compact = false }) {
  const navigate = useNavigate();
  const [tripType, setTripType] = useState(initialValues.returnDate ? 'roundtrip' : 'oneway');
  const [origin, setOrigin] = useState(initialValues.origin || 'MAA');
  const [destination, setDestination] = useState(initialValues.destination || 'DEL');
  const [departureDate, setDepartureDate] = useState(initialValues.departureDate || getFutureDate(14));
  const [returnDate, setReturnDate] = useState(initialValues.returnDate || '');
  const [passengers, setPassengers] = useState(initialValues.passengers || 1);
  const [cabinClass, setCabinClass] = useState(initialValues.cabinClass || 'economy');
  const [error, setError] = useState('');

  const handleSwap = () => {
    const prevOrigin = origin;
    setOrigin(destination);
    setDestination(prevOrigin);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    if (!origin || origin.length !== 3 || !destination || destination.length !== 3) {
      setError('Please select valid 3-letter origin and destination airports.');
      return;
    }
    if (origin === destination) {
      setError('Origin and destination airports cannot be the same.');
      return;
    }
    if (!departureDate) {
      setError('Please choose a departure date.');
      return;
    }
    if (tripType === 'roundtrip' && returnDate && returnDate < departureDate) {
      setError('Return date must be on or after the departure date.');
      return;
    }

    const searchParams = {
      origin: origin.toUpperCase(),
      destination: destination.toUpperCase(),
      departure_date: departureDate,
      return_date: tripType === 'roundtrip' && returnDate ? returnDate : null,
      passengers: Number(passengers) || 1,
      cabin_class: cabinClass,
    };

    if (onSearch) {
      onSearch(searchParams);
    } else {
      const qs = new URLSearchParams({
        origin: searchParams.origin,
        destination: searchParams.destination,
        departure_date: searchParams.departure_date,
        passengers: String(searchParams.passengers),
        cabin_class: searchParams.cabin_class,
      });
      if (searchParams.return_date) {
        qs.set('return_date', searchParams.return_date);
      }
      navigate(`/search?${qs.toString()}`);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`glass-card rounded-2xl ${compact ? 'p-4 sm:p-5' : 'p-5 sm:p-7'}`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-navy-800">
          <button
            type="button"
            onClick={() => {
              setTripType('oneway');
              setReturnDate('');
            }}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
              tripType === 'oneway'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-navy-900 dark:text-blue-400'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            One-way
          </button>
          <button
            type="button"
            onClick={() => setTripType('roundtrip')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
              tripType === 'roundtrip'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-navy-900 dark:text-blue-400'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Round-trip
          </button>
        </div>

        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Live &amp; Smart Fare Comparison
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
        <div className="md:col-span-3">
          <AirportAutocomplete
            id="search-origin"
            label="From"
            value={origin}
            onChange={setOrigin}
          />
        </div>

        <div className="flex justify-center md:col-span-1 md:pb-1">
          <button
            type="button"
            onClick={handleSwap}
            title="Swap airports"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-400 hover:text-blue-600 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-300 transition-colors"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>
        </div>

        <div className="md:col-span-3">
          <AirportAutocomplete
            id="search-destination"
            label="To"
            value={destination}
            onChange={setDestination}
          />
        </div>

        <div className={tripType === 'roundtrip' ? 'md:col-span-2' : 'md:col-span-2'}>
          <label htmlFor="departure-date" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Departure
          </label>
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400" />
            <input
              id="departure-date"
              type="date"
              min={new Date().toISOString().split('T')[0]}
              value={departureDate}
              onChange={(e) => setDepartureDate(e.target.value)}
              className="input-field pl-9"
              required
            />
          </div>
        </div>

        {tripType === 'roundtrip' && (
          <div className="md:col-span-2">
            <label htmlFor="return-date" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Return
            </label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400" />
              <input
                id="return-date"
                type="date"
                min={departureDate}
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className="input-field pl-9"
              />
            </div>
          </div>
        )}

        <div className={tripType === 'roundtrip' ? 'md:col-span-6 lg:col-span-1' : 'md:col-span-3 lg:col-span-3'}>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="passengers-select" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Travelers
              </label>
              <div className="relative">
                <Users className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-blue-600 dark:text-blue-400" />
                <select
                  id="passengers-select"
                  value={passengers}
                  onChange={(e) => setPassengers(Number(e.target.value))}
                  className="input-field pl-8 pr-2 text-xs font-medium"
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'Adult' : 'Adults'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="cabin-select" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Class
              </label>
              <div className="relative">
                <Briefcase className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-blue-600 dark:text-blue-400" />
                <select
                  id="cabin-select"
                  value={cabinClass}
                  onChange={(e) => setCabinClass(e.target.value)}
                  className="input-field pl-8 pr-2 text-xs font-medium"
                >
                  <option value="economy">Economy</option>
                  <option value="premium_economy">Prem. Econ</option>
                  <option value="business">Business</option>
                  <option value="first">First</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </p>
      )}

      <div className="mt-4 flex justify-end">
        <button type="submit" className="btn-primary w-full sm:w-auto px-7 py-3 text-sm">
          <Search className="h-4 w-4" />
          Search Flights
        </button>
      </div>
    </form>
  );
}
