import hashlib
import logging
import random
import re
from datetime import datetime, timedelta, timezone
import requests
from config.database import get_db
from config.settings import Config
from models.schemas import log_api_error, utc_now

logger = logging.getLogger(__name__)

_ISO_DURATION_RE = re.compile(r'PT(?:(\d+)H)?(?:(\d+)M)?')

_FX_CACHE = {'ts': None, 'rates': {}}
_FALLBACK_TO_INR = {
    'INR': 1.0,
    'USD': 85.0,
    'EUR': 92.0,
    'GBP': 108.0,
    'AED': 23.1,
    'SGD': 63.5,
}


def _get_fx_rate_to_inr(from_currency):
    code = (from_currency or 'INR').upper()
    if code == 'INR':
        return 1.0

    now = utc_now()
    cached_ts = _FX_CACHE.get('ts')
    if cached_ts and (now - cached_ts).total_seconds() < 3600 and code in _FX_CACHE['rates']:
        return _FX_CACHE['rates'][code]

    try:
        resp = requests.get(f'https://open.er-api.com/v6/latest/{code}', timeout=4)
        if resp.status_code == 200:
            inr_rate = resp.json().get('rates', {}).get('INR')
            if inr_rate:
                _FX_CACHE['ts'] = now
                _FX_CACHE['rates'][code] = float(inr_rate)
                return float(inr_rate)
    except Exception:
        pass

    return _FALLBACK_TO_INR.get(code, 1.0)


def _convert_amount(amount, from_currency, target_currency='INR'):
    val = float(amount or 0)
    src = (from_currency or target_currency).upper()
    dst = (target_currency or 'INR').upper()
    if src == dst:
        return round(val, 2), dst
    if dst == 'INR':
        rate = _get_fx_rate_to_inr(src)
        return round(val * rate), 'INR'
    return round(val, 2), src

MOCK_AIRLINES = [
    {'name': 'IndiGo', 'code': '6E', 'base_factor': 0.92, 'baggage': 'Cabin 7kg + Check-in 15kg'},
    {'name': 'Air India', 'code': 'AI', 'base_factor': 1.04, 'baggage': 'Cabin 7kg + Check-in 20kg'},
    {'name': 'Vistara', 'code': 'UK', 'base_factor': 1.08, 'baggage': 'Cabin 7kg + Check-in 20kg'},
    {'name': 'Akasa Air', 'code': 'QP', 'base_factor': 0.89, 'baggage': 'Cabin 7kg + Check-in 15kg'},
    {'name': 'Emirates', 'code': 'EK', 'base_factor': 1.25, 'baggage': 'Cabin 7kg + Check-in 30kg'},
    {'name': 'Singapore Airlines', 'code': 'SQ', 'base_factor': 1.28, 'baggage': 'Cabin 7kg + Check-in 30kg'},
]

DOMESTIC_INDIAN_AIRPORTS = {'MAA', 'DEL', 'BOM', 'BLR', 'HYD', 'CCU', 'COK', 'GOI', 'PNQ', 'AMD'}


def _parse_iso_duration_minutes(duration_str):
    if not duration_str:
        return 150
    match = _ISO_DURATION_RE.search(duration_str)
    if not match:
        return 150
    hours = int(match.group(1) or 0)
    minutes = int(match.group(2) or 0)
    return hours * 60 + minutes


class DuffelClient:
    """Wrapper around Duffel Air API v2 with automatic mock-mode fallback for development."""

    def __init__(self):
        self.base_url = Config.DUFFEL_API_BASE_URL
        self.token = Config.DUFFEL_API_TOKEN

    @property
    def is_live_configured(self):
        if Config.FLIGHT_DATA_MODE == 'mock':
            return False
        return bool(self.token)

    def _headers(self):
        return {
            'Authorization': f'Bearer {self.token}',
            'Duffel-Version': 'v2',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

    def search_offers(
        self,
        origin,
        destination,
        departure_date,
        return_date=None,
        passengers=1,
        cabin_class='economy',
        price_jitter=False,
    ):
        origin = origin.upper()
        destination = destination.upper()

        if self.is_live_configured:
            try:
                return self._duffel_search(
                    origin=origin,
                    destination=destination,
                    departure_date=departure_date,
                    return_date=return_date,
                    passengers=passengers,
                    cabin_class=cabin_class,
                )
            except Exception as exc:
                logger.warning('Duffel search failed, recording error: %s', exc)
                log_api_error(get_db(), 'duffel_search', str(exc), {'origin': origin, 'destination': destination})
                raise

        return self._mock_search(
            origin=origin,
            destination=destination,
            departure_date=departure_date,
            return_date=return_date,
            passengers=passengers,
            cabin_class=cabin_class,
            price_jitter=price_jitter,
        )

    def _duffel_search(self, origin, destination, departure_date, return_date, passengers, cabin_class):
        slices = [{'origin': origin, 'destination': destination, 'departure_date': departure_date}]
        if return_date:
            slices.append({'origin': destination, 'destination': origin, 'departure_date': return_date})

        payload = {
            'data': {
                'slices': slices,
                'passengers': [{'type': 'adult'} for _ in range(max(1, int(passengers)))],
                'cabin_class': cabin_class,
            }
        }
        resp = requests.post(
            f'{self.base_url}/air/offer_requests?return_offers=true',
            headers=self._headers(),
            json=payload,
            timeout=20,
        )
        if resp.status_code >= 400:
            raise RuntimeError(f'Duffel API error ({resp.status_code}): {resp.text[:300]}')

        body = resp.json().get('data', {})
        raw_offers = body.get('offers', [])[:25]
        offers = [self._normalize_duffel_offer(o, departure_date, return_date, cabin_class) for o in raw_offers]
        return {'mode': 'duffel', 'offers': offers}

    def _normalize_duffel_offer(self, raw, departure_date, return_date, cabin_class):
        slices = raw.get('slices', [])
        first_slice = slices[0] if slices else {}
        segments_raw = first_slice.get('segments', [])
        first_seg = segments_raw[0] if segments_raw else {}
        last_seg = segments_raw[-1] if segments_raw else {}

        owner = raw.get('owner') or {}
        carrier = first_seg.get('marketing_carrier') or owner
        flight_num = (
            f"{carrier.get('iata_code', owner.get('iata_code', 'FS'))}-"
            f"{first_seg.get('marketing_carrier_flight_number', '101')}"
        )

        normalized_segments = []
        for seg in segments_raw:
            seg_carrier = seg.get('marketing_carrier') or owner
            normalized_segments.append({
                'flight_number': f"{seg_carrier.get('iata_code', '')}-{seg.get('marketing_carrier_flight_number', '')}",
                'airline': seg_carrier.get('name', owner.get('name', 'Airline')),
                'origin': (seg.get('origin') or {}).get('iata_code'),
                'destination': (seg.get('destination') or {}).get('iata_code'),
                'departure_time': seg.get('departing_at'),
                'arrival_time': seg.get('arriving_at'),
                'duration_minutes': _parse_iso_duration_minutes(seg.get('duration')),
                'aircraft': (seg.get('aircraft') or {}).get('name', 'Commercial Jet'),
            })

        conditions = raw.get('conditions') or {}
        refund_info = conditions.get('refund_before_departure') or {}
        refund_policy = (
            'Refundable before departure'
            if refund_info.get('allowed')
            else 'Non-refundable / carrier rules apply'
        )

        provider_currency = (raw.get('total_currency') or 'INR').upper()
        provider_total = float(raw.get('total_amount', 0) or 0)
        provider_base = float(raw.get('base_amount', 0) or 0)
        provider_tax = float(raw.get('tax_amount', 0) or 0)

        target_currency = Config.DISPLAY_CURRENCY or 'INR'
        display_total, final_currency = _convert_amount(provider_total, provider_currency, target_currency)
        display_base, _ = _convert_amount(provider_base, provider_currency, target_currency)
        display_tax, _ = _convert_amount(provider_tax, provider_currency, target_currency)

        return {
            'provider_offer_id': raw.get('id'),
            'provider': 'duffel',
            'is_mock': False,
            'origin': (first_slice.get('origin') or {}).get('iata_code'),
            'destination': (first_slice.get('destination') or {}).get('iata_code'),
            'departure_date': departure_date,
            'return_date': return_date,
            'airline': owner.get('name', carrier.get('name', 'Airline')),
            'airline_code': owner.get('iata_code', carrier.get('iata_code', 'XX')),
            'airline_logo_url': owner.get('logo_symbol_url'),
            'flight_number': flight_num,
            'departure_time': first_seg.get('departing_at'),
            'arrival_time': last_seg.get('arriving_at'),
            'duration_minutes': _parse_iso_duration_minutes(first_slice.get('duration')),
            'stops': max(0, len(segments_raw) - 1),
            'cabin_class': cabin_class,
            'baggage': 'Check airline allowance in fare details',
            'price': float(display_total),
            'currency': final_currency,
            'provider_price': provider_total,
            'provider_currency': provider_currency,
            'provider_passenger_ids': [p.get('id') for p in (raw.get('passengers') or []) if p.get('id')],
            'fare_breakdown': {
                'base_amount': float(display_base),
                'tax_amount': float(display_tax),
            },
            'conditions': {'refund_policy': refund_policy},
            'itinerary': {'segments': normalized_segments, 'slices_count': len(slices)},
            'offer_expiry': raw.get('expires_at'),
            'fetched_at': utc_now(),
        }

    def _mock_search(
        self,
        origin,
        destination,
        departure_date,
        return_date=None,
        passengers=1,
        cabin_class='economy',
        price_jitter=False,
    ):
        is_domestic = origin in DOMESTIC_INDIAN_AIRPORTS and destination in DOMESTIC_INDIAN_AIRPORTS
        base_fare = 5600 if is_domestic else 24500
        if return_date:
            base_fare = int(base_fare * 1.85)

        cabin_multiplier = {
            'economy': 1.0,
            'premium_economy': 1.45,
            'business': 2.6,
            'first': 4.1,
        }.get(cabin_class, 1.0)

        seed_str = f'{origin}-{destination}-{departure_date}-{cabin_class}'
        seed_int = int(hashlib.md5(seed_str.encode('utf-8')).hexdigest()[:8], 16)
        rng = random.Random(seed_int)

        airlines_pool = MOCK_AIRLINES[:4] if is_domestic else MOCK_AIRLINES[1:]
        offers = []

        for idx, airline in enumerate(airlines_pool):
            dep_hour = 6 + (idx * 3 + rng.randint(0, 1)) % 16
            dep_min = rng.choice([0, 15, 30, 45])
            stops = 0 if idx < 3 else 1
            base_duration = 145 if is_domestic else 340
            duration_mins = base_duration + (stops * 85) + rng.randint(-15, 25)

            dep_dt = datetime.strptime(departure_date, '%Y-%m-%d').replace(
                hour=dep_hour, minute=dep_min, tzinfo=timezone.utc
            )
            arr_dt = dep_dt + timedelta(minutes=duration_mins)

            raw_price = base_fare * airline['base_factor'] * cabin_multiplier * max(1, int(passengers))
            if stops == 1:
                raw_price *= 0.91
            if price_jitter:
                raw_price *= random.uniform(0.84, 1.12)
            else:
                raw_price *= rng.uniform(0.92, 1.08)

            final_price = round(raw_price / 10) * 10
            flight_num = f"{airline['code']}-{200 + ((seed_int + idx * 37) % 700)}"
            offer_id = f"mock_off_{origin}_{destination}_{departure_date}_{airline['code']}_{idx}"

            segments = []
            if stops == 0:
                segments.append({
                    'flight_number': flight_num,
                    'airline': airline['name'],
                    'origin': origin,
                    'destination': destination,
                    'departure_time': dep_dt.isoformat(),
                    'arrival_time': arr_dt.isoformat(),
                    'duration_minutes': duration_mins,
                    'aircraft': 'Airbus A320neo' if is_domestic else 'Boeing 787-9',
                })
            else:
                hub = 'BOM' if origin != 'BOM' and destination != 'BOM' else 'HYD'
                mid_dt = dep_dt + timedelta(minutes=duration_mins // 2 - 25)
                mid_dep = mid_dt + timedelta(minutes=50)
                segments.extend([
                    {
                        'flight_number': flight_num,
                        'airline': airline['name'],
                        'origin': origin,
                        'destination': hub,
                        'departure_time': dep_dt.isoformat(),
                        'arrival_time': mid_dt.isoformat(),
                        'duration_minutes': duration_mins // 2 - 25,
                        'aircraft': 'Airbus A320neo',
                    },
                    {
                        'flight_number': f"{airline['code']}-{400 + idx}",
                        'airline': airline['name'],
                        'origin': hub,
                        'destination': destination,
                        'departure_time': mid_dep.isoformat(),
                        'arrival_time': arr_dt.isoformat(),
                        'duration_minutes': duration_mins // 2 - 25,
                        'aircraft': 'Airbus A321neo',
                    },
                ])

            offers.append({
                'provider_offer_id': offer_id,
                'provider': 'mock_duffel',
                'is_mock': True,
                'origin': origin,
                'destination': destination,
                'departure_date': departure_date,
                'return_date': return_date,
                'airline': airline['name'],
                'airline_code': airline['code'],
                'airline_logo_url': None,
                'flight_number': flight_num,
                'departure_time': dep_dt.isoformat(),
                'arrival_time': arr_dt.isoformat(),
                'duration_minutes': duration_mins,
                'stops': stops,
                'cabin_class': cabin_class,
                'baggage': airline['baggage'],
                'price': float(final_price),
                'currency': 'INR',
                'fare_breakdown': {
                    'base_amount': round(final_price * 0.82, 2),
                    'tax_amount': round(final_price * 0.18, 2),
                },
                'conditions': {
                    'refund_policy': 'Mock dev policy: Refundable up to 24h before departure with standard fee.',
                },
                'itinerary': {'segments': segments, 'slices_count': 2 if return_date else 1},
                'offer_expiry': (utc_now() + timedelta(minutes=45)).isoformat(),
                'fetched_at': utc_now(),
            })

        return {'mode': 'mock', 'offers': sorted(offers, key=lambda o: o['price'])}

    def revalidate_offer(self, offer_id, cached_offer=None):
        if self.is_live_configured and not str(offer_id).startswith('mock_off_'):
            resp = requests.get(
                f'{self.base_url}/air/offers/{offer_id}',
                headers=self._headers(),
                timeout=15,
            )
            if resp.status_code == 404 or resp.status_code == 410:
                return {'valid': False, 'offer': None, 'price_changed': False}
            if resp.status_code >= 400:
                log_api_error(get_db(), 'duffel_revalidate', resp.text[:300], {'offer_id': offer_id})
                return {'valid': False, 'offer': None, 'price_changed': False}

            raw = resp.json().get('data', {})
            dep_date = (cached_offer or {}).get('departure_date', '')
            ret_date = (cached_offer or {}).get('return_date')
            cabin = (cached_offer or {}).get('cabin_class', 'economy')
            latest = self._normalize_duffel_offer(raw, dep_date, ret_date, cabin)
            price_changed = bool(cached_offer and float(cached_offer.get('price', 0)) != float(latest['price']))
            return {'valid': True, 'offer': latest, 'price_changed': price_changed}

        # Mock mode revalidation checks expiry timestamp
        if not cached_offer:
            return {'valid': False, 'offer': None, 'price_changed': False}

        expiry_raw = cached_offer.get('offer_expiry')
        if expiry_raw:
            try:
                exp_dt = datetime.fromisoformat(str(expiry_raw).replace('Z', '+00:00'))
                if exp_dt.tzinfo is None:
                    exp_dt = exp_dt.replace(tzinfo=timezone.utc)
                if exp_dt < utc_now():
                    return {'valid': False, 'offer': None, 'price_changed': False}
            except ValueError:
                pass

        return {'valid': True, 'offer': cached_offer, 'price_changed': False}

    def create_order(self, offer_id, passengers, total_amount, currency='INR', provider_passenger_ids=None):
        if self.is_live_configured and not str(offer_id).startswith('mock_off_'):
            passenger_ids = list(provider_passenger_ids or [])
            pay_amount = float(total_amount)
            pay_currency = currency

            if len(passenger_ids) < len(passengers):
                offer_resp = requests.get(
                    f'{self.base_url}/air/offers/{offer_id}',
                    headers=self._headers(),
                    timeout=15,
                )
                if offer_resp.status_code < 400:
                    offer_data = offer_resp.json().get('data', {})
                    passenger_ids = [p.get('id') for p in (offer_data.get('passengers') or []) if p.get('id')]
                    if offer_data.get('total_amount'):
                        pay_amount = float(offer_data['total_amount'])
                    if offer_data.get('total_currency'):
                        pay_currency = offer_data['total_currency']

            duffel_passengers = []
            for idx, p in enumerate(passengers):
                raw_phone = re.sub(r'[\s\-()]', '', str(p.get('phone_number') or '+919876543210'))
                if not raw_phone.startswith('+'):
                    raw_phone = f'+91{raw_phone}' if len(raw_phone) == 10 else f'+{raw_phone}'
                passenger_entry = {
                    'type': 'adult',
                    'title': p.get('title', 'mr'),
                    'given_name': p.get('given_name', 'Traveler'),
                    'family_name': p.get('family_name', 'User'),
                    'born_on': p.get('born_on', '1995-01-01'),
                    'gender': p.get('gender', 'm'),
                    'email': p.get('email'),
                    'phone_number': raw_phone,
                }
                if idx < len(passenger_ids) and passenger_ids[idx]:
                    passenger_entry['id'] = passenger_ids[idx]
                duffel_passengers.append(passenger_entry)

            payload = {
                'data': {
                    'type': 'instant',
                    'selected_offers': [offer_id],
                    'passengers': duffel_passengers,
                    'payments': [{'type': 'balance', 'currency': pay_currency, 'amount': f'{pay_amount:.2f}'}],
                }
            }
            resp = requests.post(
                f'{self.base_url}/air/orders',
                headers=self._headers(),
                json=payload,
                timeout=25,
            )
            if resp.status_code >= 400:
                log_api_error(get_db(), 'duffel_order', resp.text[:300], {'offer_id': offer_id})
                return {'confirmed': False, 'error': f'Provider rejected booking: {resp.text[:200]}'}
            order = resp.json().get('data', {})
            return {
                'confirmed': True,
                'provider_order_id': order.get('id'),
                'booking_reference': order.get('booking_reference'),
                'mode': 'duffel',
            }

        # Mock confirmation only after payment verification
        suffix = hashlib.md5(f'{offer_id}-{utc_now().timestamp()}'.encode('utf-8')).hexdigest()[:6].upper()
        return {
            'confirmed': True,
            'provider_order_id': f'ord_mock_{suffix}',
            'booking_reference': f'FS{suffix}',
            'mode': 'mock',
        }

    def cancel_order(self, provider_order_id):
        if self.is_live_configured and not str(provider_order_id).startswith('ord_mock_'):
            resp = requests.post(
                f'{self.base_url}/air/order_cancellations',
                headers=self._headers(),
                json={'data': {'order_id': provider_order_id}},
                timeout=20,
            )
            if resp.status_code >= 400:
                log_api_error(get_db(), 'duffel_cancel', resp.text[:300], {'order_id': provider_order_id})
                return {'cancelled': False, 'error': resp.text[:200]}
            cancel_id = resp.json().get('data', {}).get('id')
            confirm = requests.post(
                f'{self.base_url}/air/order_cancellations/{cancel_id}/actions/confirm',
                headers=self._headers(),
                timeout=20,
            )
            if confirm.status_code >= 400:
                return {'cancelled': False, 'error': confirm.text[:200]}
            return {'cancelled': True, 'mode': 'duffel'}

        return {'cancelled': True, 'mode': 'mock'}


duffel_client = DuffelClient()
