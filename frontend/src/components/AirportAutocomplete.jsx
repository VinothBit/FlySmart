import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { AIRPORTS } from '../data/airports';

export default function AirportAutocomplete({ label, value, onChange, placeholder = 'City or IATA code', id }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  const selectedAirport = AIRPORTS.find((a) => a.code === value);

  useEffect(() => {
    if (selectedAirport) {
      setQuery(`${selectedAirport.city} (${selectedAirport.code})`);
    } else if (value) {
      setQuery(value);
    } else {
      setQuery('');
    }
  }, [value, selectedAirport]);

  useEffect(() => {
    const onClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const filtered = AIRPORTS.filter((airport) => {
    const q = query.trim().toLowerCase();
    if (!q || (selectedAirport && query === `${selectedAirport.city} (${selectedAirport.code})`)) {
      return true;
    }
    return (
      airport.code.toLowerCase().includes(q) ||
      airport.city.toLowerCase().includes(q) ||
      airport.name.toLowerCase().includes(q) ||
      airport.country.toLowerCase().includes(q)
    );
  }).slice(0, 30);

  const customIata = query.trim().toUpperCase();
  const isCustomCode =
    /^[A-Z]{3}$/.test(customIata) && !AIRPORTS.some((a) => a.code === customIata);

  const handleSelect = (airport) => {
    onChange(airport.code);
    setQuery(`${airport.city} (${airport.code})`);
    setOpen(false);
  };

  const handleInputChange = (e) => {
    const next = e.target.value;
    setQuery(next);
    setOpen(true);
    const cleaned = next.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(cleaned)) {
      onChange(cleaned);
    }
  };

  return (
    <div className="relative" ref={wrapperRef}>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </label>
      )}
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400" />
        <input
          id={id}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={handleInputChange}
          placeholder={placeholder}
          autoComplete="off"
          className="input-field pl-9 font-medium"
        />
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-navy-700 dark:bg-navy-900">
          {filtered.length === 0 && !isCustomCode ? (
            <div className="px-3 py-2.5 text-xs text-slate-500">
              No matching airport in list. Type any 3-letter IATA code (e.g. CJB, TRZ, IXM).
            </div>
          ) : (
            <>
              {isCustomCode && (
                <button
                  type="button"
                  onClick={() => {
                    onChange(customIata);
                    setQuery(customIata);
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-blue-50 dark:hover:bg-navy-800 transition-colors"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      Use airport code {customIata}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Track any worldwide Google Flights IATA code
                    </p>
                  </div>
                  <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                    {customIata}
                  </span>
                </button>
              )}
              {filtered.map((airport) => (
                <button
                  key={airport.code}
                  type="button"
                  onClick={() => handleSelect(airport)}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-blue-50 dark:hover:bg-navy-800 transition-colors"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {airport.city}, {airport.country}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                      {airport.name}
                    </p>
                  </div>
                  <span className="rounded-md bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                    {airport.code}
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
