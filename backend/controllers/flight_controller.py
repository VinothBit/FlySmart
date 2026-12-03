from flask import jsonify, request
from config.database import get_db
from integrations.duffel_client import duffel_client
from middleware.validators import validate_iata, validate_iso_date
from models.schemas import serialize_doc, utc_now


def search_flights():
    data = request.get_json(silent=True) or {}
    origin = (data.get('origin') or '').strip().upper()
    destination = (data.get('destination') or '').strip().upper()
    departure_date = (data.get('departure_date') or '').strip()
    return_date = (data.get('return_date') or '').strip() or None
    passengers = int(data.get('passengers') or 1)
    cabin_class = (data.get('cabin_class') or 'economy').strip().lower()

    if not validate_iata(origin) or not validate_iata(destination):
        return jsonify({'error': 'Valid 3-letter IATA origin and destination codes are required.'}), 400
    if origin == destination:
        return jsonify({'error': 'Origin and destination cannot be the same airport.'}), 400
    if not validate_iso_date(departure_date):
        return jsonify({'error': 'Valid departure_date (YYYY-MM-DD) is required.'}), 400
    if return_date and not validate_iso_date(return_date):
        return jsonify({'error': 'Valid return_date (YYYY-MM-DD) is required.'}), 400
    if cabin_class not in ('economy', 'premium_economy', 'business', 'first'):
        cabin_class = 'economy'

    try:
        result = duffel_client.search_offers(
            origin=origin,
            destination=destination,
            departure_date=departure_date,
            return_date=return_date,
            passengers=passengers,
            cabin_class=cabin_class,
        )
    except Exception as exc:
        return jsonify({'error': f'Flight provider search failed: {exc}'}), 502

    db = get_db()
    serialized_offers = []
    for offer in result['offers']:
        db.flights.update_one(
            {'provider_offer_id': offer['provider_offer_id']},
            {'$set': offer},
            upsert=True,
        )
        serialized_offers.append(serialize_doc(offer))

    return jsonify({
        'mode': result['mode'],
        'count': len(serialized_offers),
        'offers': serialized_offers,
    }), 200


def get_flight_details(offer_id):
    db = get_db()
    cached = db.flights.find_one({'provider_offer_id': offer_id})

    if not cached and duffel_client.is_live_configured:
        reval = duffel_client.revalidate_offer(offer_id)
        if reval['valid'] and reval['offer']:
            db.flights.update_one(
                {'provider_offer_id': offer_id},
                {'$set': reval['offer']},
                upsert=True,
            )
            cached = reval['offer']

    if not cached:
        return jsonify({'error': 'Flight offer not found or expired.'}), 404

    return jsonify({'offer': serialize_doc(cached)}), 200


def revalidate_flight_offer():
    data = request.get_json(silent=True) or {}
    offer_id = (data.get('provider_offer_id') or '').strip()
    if not offer_id:
        return jsonify({'error': 'provider_offer_id is required.'}), 400

    db = get_db()
    cached = db.flights.find_one({'provider_offer_id': offer_id})
    reval = duffel_client.revalidate_offer(offer_id, cached_offer=cached)

    if reval['valid'] and reval['offer']:
        offer_doc = dict(reval['offer'])
        offer_doc['fetched_at'] = utc_now()
        db.flights.update_one(
            {'provider_offer_id': offer_id},
            {'$set': offer_doc},
            upsert=True,
        )
        return jsonify({
            'valid': True,
            'price_changed': reval['price_changed'],
            'offer': serialize_doc(offer_doc),
        }), 200

    return jsonify({
        'valid': False,
        'price_changed': False,
        'offer': None,
        'message': 'Offer expired or unavailable.',
    }), 200
