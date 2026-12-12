import logging
from datetime import datetime, timezone
import requests
from config.database import get_db
from config.settings import Config
from models.schemas import log_api_error, utc_now

logger = logging.getLogger(__name__)

_ROUTE_CACHE = {}
_CACHE_TTL_SECONDS = 300  # 5-minute cache to protect free monthly quota


class SerpApiFlightsClient:
    """Real-time Google Flights fare client via SerpApi (free tier: 250 searches/month)."""

    endpoint = 'https://serpapi.com/search.json'

    @property
    def is_configured(self):
        if Config.FLIGHT_DATA_MODE == 'mock':
            return False
        return bool(Config.SERPAPI_API_KEY)

    def search_offers(
        self,
        origin,
        destination,
        departure_date,
        return_date=None,
        cabin_class='economy',
        use_cache=True,
    ):
        origin = origin.upper()
        destination = destination.upper()
        currency = Config.DISPLAY_CURRENCY or 'INR'
        cache_key = f'{origin}:{destination}:{departure_date}:{return_date or ""}:{cabin_class}:{currency}'

        if use_cache and cache_key in _ROUTE_CACHE:
            cached_at, cached_payload = _ROUTE_CACHE[cache_key]
            if (datetime.now(timezone.utc) - cached_at).total_seconds() < _CACHE_TTL_SECONDS:
                return cached_payload

        travel_class_map = {
            'economy': 1,
            'premium_economy': 2,
            'business': 3,
            'first': 4,
        }
        params = {
            'engine': 'google_flights',
            'departure_id': origin,
            'arrival_id': destination,
            'outbound_date': departure_date,
            'type': 1 if return_date else 2,
            'currency': currency,
            'hl': 'en',
            'travel_class': travel_class_map.get(cabin_class, 1),
            'api_key': Config.SERPAPI_API_KEY,
        }
        if return_date:
            params['return_date'] = return_date

        try:
            resp = requests.get(self.endpoint, params=params, timeout=25)
            if resp.status_code >= 400:
                raise RuntimeError(f'SerpApi HTTP {resp.status_code}: {resp.text[:300]}')
            data = resp.json()
            if data.get('error'):
                raise RuntimeError(f"SerpApi error: {data['error']}")
        except Exception as exc:
            logger.warning('SerpApi Google Flights failed: %s', exc)
            log_api_error(get_db(), 'serpapi_google_flights', str(exc), {'origin': origin, 'destination': destination})
            raise

        raw_itineraries = list(data.get('best_flights') or []) + list(data.get('other_flights') or [])
        offers = []
        for idx, item in enumerate(raw_itineraries):
            price = item.get('price')
            if price is None:
                continue
            flights = item.get('flights') or []
            first_seg = flights[0] if flights else {}
            last_seg = flights[-1] if flights else {}
            dep_airport = first_seg.get('departure_airport') or {}
            arr_airport = last_seg.get('arrival_airport') or {}

            airline_name = first_seg.get('airline') or 'Airline'
            flight_number = first_seg.get('flight_number') or f'GF-{idx + 1}'

            offers.append({
                'provider_offer_id': f'serp_{origin}_{destination}_{departure_date}_{idx}',
                'provider': 'serpapi_google_flights',
                'is_mock': False,
                'origin': dep_airport.get('id') or origin,
                'destination': arr_airport.get('id') or destination,
                'departure_date': departure_date,
                'return_date': return_date,
                'airline': airline_name,
                'airline_code': (flight_number.split(' ')[0] if flight_number else airline_name[:2]).upper(),
                'airline_logo_url': item.get('airline_logo') or first_seg.get('airline_logo'),
                'flight_number': flight_number,
                'departure_time': dep_airport.get('time'),
                'arrival_time': arr_airport.get('time'),
                'duration_minutes': item.get('total_duration') or first_seg.get('duration') or 0,
                'stops': max(0, len(flights) - 1),
                'cabin_class': cabin_class,
                'price': float(price),
                'currency': currency,
                'fetched_at': utc_now(),
            })

        offers.sort(key=lambda o: o['price'])
        result = {
            'mode': 'google_flights',
            'offers': offers,
            'price_insights': data.get('price_insights') or {},
        }
        if use_cache and offers:
            _ROUTE_CACHE[cache_key] = (datetime.now(timezone.utc), result)
        return result


serpapi_client = SerpApiFlightsClient()
