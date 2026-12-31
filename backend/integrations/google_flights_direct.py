import base64
import json
import logging
import re
import time
from datetime import datetime, timezone
import requests
from config.database import get_db
from config.settings import Config
from integrations import flights_pb2 as pb
from models.schemas import log_api_error, utc_now

logger = logging.getLogger(__name__)

_DIRECT_CACHE = {}
_CACHE_TTL_SECONDS = 300
_DS1_RE = re.compile(r'<script[^>]*class=["\']?ds:1["\']?[^>]*>(.*?)</script>', re.S)
_DS1_CALLBACK_RE = re.compile(
    r"AF_initDataCallback\(\{[^}]*key:\s*['\"]ds:1['\"][^}]*data:(\[.*?)(?:,\s*sideChannel:|}\s*\);)",
    re.S,
)


def _format_simple_dt(date_tuple, time_pair):
    try:
        y, m, d = date_tuple[0], date_tuple[1], date_tuple[2]
        padded = [*(time_pair or []), None, None]
        hh = int(padded[0] or 0)
        mm = int(padded[1] or 0)
        return f'{y:04d}-{m:02d}-{d:02d}T{hh:02d}:{mm:02d}:00'
    except Exception:
        return None


class GoogleFlightsDirectClient:
    """Free real-time Google Flights client (zero API key, zero phone verification)."""

    url = 'https://www.google.com/travel/flights'

    def _build_tfs(self, origin, destination, departure_date, return_date=None, cabin_class='economy'):
        seat_map = {
            'economy': pb.ECONOMY,
            'premium_economy': pb.PREMIUM_ECONOMY,
            'business': pb.BUSINESS,
            'first': pb.FIRST,
        }
        flight_data = [
            pb.FlightData(
                date=departure_date,
                from_airport=pb.Airport(airport=origin),
                to_airport=pb.Airport(airport=destination),
            )
        ]
        trip = pb.ONE_WAY
        if return_date:
            trip = pb.ROUND_TRIP
            flight_data.append(
                pb.FlightData(
                    date=return_date,
                    from_airport=pb.Airport(airport=destination),
                    to_airport=pb.Airport(airport=origin),
                )
            )
        info = pb.Info(
            data=flight_data,
            seat=seat_map.get(cabin_class, pb.ECONOMY),
            trip=trip,
            passengers=[pb.ADULT],
        )
        return base64.b64encode(info.SerializeToString()).decode('utf-8')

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
        cache_key = f'gf:{origin}:{destination}:{departure_date}:{return_date or ""}:{cabin_class}:{currency}'

        if use_cache and cache_key in _DIRECT_CACHE:
            cached_at, cached_payload = _DIRECT_CACHE[cache_key]
            if (datetime.now(timezone.utc) - cached_at).total_seconds() < _CACHE_TTL_SECONDS:
                return cached_payload

        tfs = self._build_tfs(origin, destination, departure_date, return_date, cabin_class)
        headers = {
            'User-Agent': (
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
                'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
            ),
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Referer': 'https://www.google.com/travel/flights',
            'Cookie': 'CONSENT=YES+cb; SOCS=CAESHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVuIAEaBgiA_LyaBg',
        }
        base_params = {'tfs': tfs, 'hl': 'en', 'curr': currency}
        if currency == 'INR':
            base_params['gl'] = 'in'

        payload = None
        last_exc = None
        session = None

        for attempt in range(3):
            try:
                req_params = dict(base_params)
                if attempt == 0:
                    resp = requests.get(self.url, params=req_params, headers=headers, timeout=20)
                else:
                    if session is None:
                        session = requests.Session()
                        session.headers.update(headers)
                    if attempt == 1:
                        # Warm up session cookies before requesting encoded tfs route
                        session.get(
                            self.url,
                            params={'hl': 'en', 'curr': currency, **({'gl': 'in'} if currency == 'INR' else {})},
                            timeout=12,
                        )
                    elif attempt == 2:
                        req_params.pop('gl', None)
                    resp = session.get(self.url, params=req_params, timeout=20)
                if resp.status_code >= 400:
                    raise RuntimeError(f'Google Flights HTTP {resp.status_code}')
                match = _DS1_RE.search(resp.text)
                if match:
                    raw_js = match.group(1)
                    data_str = raw_js.split('data:', 1)[1].rsplit(',', 1)[0]
                    if data_str.endswith('errorHasStatus: true'):
                        raise RuntimeError('No flights found for this route/date')
                    payload = json.loads(data_str)
                    break

                cb_match = _DS1_CALLBACK_RE.search(resp.text)
                if cb_match:
                    payload = json.loads(cb_match.group(1).strip())
                    break

                raise RuntimeError('Google Flights response missing ds:1 fare payload')
            except Exception as exc:
                last_exc = exc
                if attempt < 2:
                    time.sleep(0.7)
                    continue

        if payload is None and last_exc is not None:
            logger.warning('Google Flights direct fetch failed: %s', last_exc)
            log_api_error(
                get_db(),
                'google_flights_direct',
                str(last_exc),
                {'origin': origin, 'destination': destination, 'departure_date': departure_date},
            )
            raise last_exc

        buckets = []
        for idx_section in (2, 3):
            if payload and len(payload) > idx_section and isinstance(payload[idx_section], list):
                section = payload[idx_section]
                if len(section) > 0 and isinstance(section[0], list):
                    buckets.extend(section[0])
                if len(section) > 1 and isinstance(section[1], list):
                    buckets.extend(section[1])

        offers = []
        for idx, row in enumerate(buckets):
            try:
                flight = row[0]
                price = row[1][0][1]
                if price is None:
                    continue
                airlines_list = flight[1] or []
                segments = flight[2] or []
                first_seg = segments[0] if segments else []
                last_seg = segments[-1] if segments else []

                airline_name = airlines_list[0] if airlines_list else 'Airline'
                carrier_info = first_seg[22] if len(first_seg) > 22 and isinstance(first_seg[22], list) else []
                airline_code = carrier_info[0] if len(carrier_info) > 0 and carrier_info[0] else airline_name[:2].upper()
                flight_num = (
                    f'{carrier_info[0]} {carrier_info[1]}'
                    if len(carrier_info) >= 2 and carrier_info[0] and carrier_info[1]
                    else f'{airline_code}-{idx + 1}'
                )
                dep_time = _format_simple_dt(first_seg[20], first_seg[8]) if len(first_seg) > 20 else None
                arr_time = _format_simple_dt(last_seg[21], last_seg[10]) if len(last_seg) > 21 else None
                total_duration = sum(int(s[11] or 0) for s in segments if len(s) > 11)

                offers.append({
                    'provider_offer_id': f'gf_{origin}_{destination}_{departure_date}_{idx}',
                    'provider': 'google_flights_direct',
                    'is_mock': False,
                    'origin': first_seg[3] if len(first_seg) > 3 else origin,
                    'destination': last_seg[6] if len(last_seg) > 6 else destination,
                    'departure_date': departure_date,
                    'return_date': return_date,
                    'airline': airline_name,
                    'airline_code': airline_code,
                    'flight_number': flight_num,
                    'departure_time': dep_time,
                    'arrival_time': arr_time,
                    'duration_minutes': total_duration,
                    'stops': max(0, len(segments) - 1),
                    'cabin_class': cabin_class,
                    'price': float(price),
                    'currency': currency,
                    'fetched_at': utc_now(),
                })
            except Exception:
                continue

        offers.sort(key=lambda o: o['price'])
        result = {'mode': 'google_flights', 'offers': offers}
        if use_cache and offers:
            _DIRECT_CACHE[cache_key] = (datetime.now(timezone.utc), result)
        return result


google_flights_direct_client = GoogleFlightsDirectClient()
