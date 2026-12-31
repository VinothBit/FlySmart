from bson import ObjectId
from flask import g, jsonify, request
from config.database import get_db
from integrations.flight_provider import fetch_flight_offers
from middleware.validators import validate_iata, validate_iso_date, validate_positive_number
from models.schemas import get_client_ip, log_user_activity, serialize_doc, utc_now
from price_tracker.tracker_service import check_single_alert, extract_flight_metadata, maybe_notify_alert


def create_alert():
    data = request.get_json(silent=True) or {}
    origin = (data.get('origin') or '').strip().upper()
    destination = (data.get('destination') or '').strip().upper()
    departure_date = (data.get('departure_date') or '').strip()
    target_price = data.get('target_price')
    current_price = data.get('current_price')
    currency = (data.get('currency') or 'INR').strip().upper()
    provider_offer_reference = data.get('provider_offer_reference')
    notification_enabled = bool(data.get('notification_enabled', True))

    if not validate_iata(origin) or not validate_iata(destination):
        return jsonify({'error': 'Valid 3-letter origin and destination codes are required.'}), 400
    if origin == destination:
        return jsonify({'error': 'Origin and destination airports cannot be the same.'}), 400
    if not validate_iso_date(departure_date):
        return jsonify({'error': 'Valid departure_date (YYYY-MM-DD) is required.'}), 400
    if not validate_positive_number(target_price):
        return jsonify({'error': 'target_price must be a positive number.'}), 400

    db = get_db()
    now = utc_now()
    curr_val = float(current_price) if current_price is not None else None

    meta = {
        'airline': None,
        'flight_number': None,
        'departure_time': None,
        'arrival_time': None,
        'duration_minutes': None,
        'stops': None,
        'data_source': None,
        'airline_url': None,
        'available_flights': [],
        'offers_count': 0,
    }

    price_fetch_error = None
    if curr_val is None:
        try:
            search_res = fetch_flight_offers(
                origin=origin,
                destination=destination,
                departure_date=departure_date,
                passengers=1,
                cabin_class='economy',
            )
            extracted = extract_flight_metadata(search_res, fallback_currency=currency)
            if extracted:
                curr_val = extracted['price']
                currency = extracted['currency']
                meta = extracted['meta']
            else:
                price_fetch_error = 'No live flight offers found for this route and date.'
        except Exception as exc:
            curr_val = None
            price_fetch_error = str(exc)

    alert_doc = {
        'user_id': g.current_user_id,
        'origin': origin,
        'destination': destination,
        'departure_date': departure_date,
        'provider_offer_reference': provider_offer_reference,
        'target_price': float(target_price),
        'current_price': curr_val,
        'previous_price': curr_val,
        'currency': currency,
        **meta,
        'alert_status': 'active' if notification_enabled else 'paused',
        'notification_enabled': notification_enabled,
        'last_checked_at': now if curr_val is not None else None,
        'last_notified_price': None,
        'last_notified_type': None,
        'created_at': now,
    }
    inserted = db.price_alerts.insert_one(alert_doc)
    alert_doc['_id'] = inserted.inserted_id

    # Seed initial price observation if current_price was supplied
    notification_sent = False
    notification_message = None
    if curr_val is not None:
        db.price_history.insert_one({
            'alert_id': str(inserted.inserted_id),
            'observed_price': curr_val,
            'currency': currency,
            'recorded_at': now,
        })
        notification_type, notification_sent, notification_message = maybe_notify_alert(
            db=db,
            alert=alert_doc,
            previous_price=curr_val,
            new_price=curr_val,
        )
        if notification_sent:
            alert_doc['last_notified_price'] = curr_val
            alert_doc['last_notified_type'] = notification_type
            db.price_alerts.update_one(
                {'_id': inserted.inserted_id},
                {'$set': {'last_notified_price': curr_val, 'last_notified_type': notification_type}},
            )

    log_user_activity(
        db=db,
        user=getattr(g, 'current_user', None),
        action='create_alert',
        description=f"Created alert {origin} → {destination} ({departure_date}, target {currency} {int(round(float(target_price)))})",
        metadata={'alert_id': str(inserted.inserted_id), 'origin': origin, 'destination': destination},
        ip_address=get_client_ip(request),
    )

    return jsonify({
        'message': 'Price alert created.',
        'alert': serialize_doc(alert_doc),
        'notification_sent': notification_sent,
        'notification_message': notification_message,
        'price_fetch_error': price_fetch_error,
    }), 201


def list_alerts():
    db = get_db()
    cursor = db.price_alerts.find({'user_id': g.current_user_id}).sort('created_at', -1)
    alerts = [serialize_doc(doc) for doc in cursor]
    return jsonify({'alerts': alerts}), 200


def _find_owned_alert(alert_id):
    db = get_db()
    try:
        oid = ObjectId(alert_id)
    except Exception:
        return None, (jsonify({'error': 'Invalid alert ID.'}), 400)

    alert = db.price_alerts.find_one({'_id': oid})
    if not alert:
        return None, (jsonify({'error': 'Price alert not found.'}), 404)
    if alert['user_id'] != g.current_user_id and g.current_user.get('role') != 'admin':
        return None, (jsonify({'error': 'Unauthorized access to this alert.'}), 403)
    return alert, None


def get_alert(alert_id):
    alert, err = _find_owned_alert(alert_id)
    if err:
        return err
    return jsonify({'alert': serialize_doc(alert)}), 200


def update_alert(alert_id):
    alert, err = _find_owned_alert(alert_id)
    if err:
        return err

    data = request.get_json(silent=True) or {}
    updates = {}
    if 'target_price' in data:
        if not validate_positive_number(data['target_price']):
            return jsonify({'error': 'target_price must be positive.'}), 400
        updates['target_price'] = float(data['target_price'])

    if 'notification_enabled' in data:
        enabled = bool(data['notification_enabled'])
        updates['notification_enabled'] = enabled
        updates['alert_status'] = 'active' if enabled else 'paused'

    if 'alert_status' in data and data['alert_status'] in ('active', 'paused', 'completed'):
        updates['alert_status'] = data['alert_status']

    if not updates:
        return jsonify({'alert': serialize_doc(alert)}), 200

    db = get_db()
    db.price_alerts.update_one({'_id': alert['_id']}, {'$set': updates})
    updated = db.price_alerts.find_one({'_id': alert['_id']})

    notification_sent = False
    notification_message = None
    if updated and updated.get('current_price') is not None:
        curr_val = float(updated['current_price'])
        notification_type, notification_sent, notification_message = maybe_notify_alert(
            db=db,
            alert=updated,
            previous_price=curr_val,
            new_price=curr_val,
        )
        if notification_sent:
            db.price_alerts.update_one(
                {'_id': alert['_id']},
                {'$set': {'last_notified_price': curr_val, 'last_notified_type': notification_type}},
            )
            updated = db.price_alerts.find_one({'_id': alert['_id']})

    log_user_activity(
        db=db,
        user=getattr(g, 'current_user', None),
        action='update_alert',
        description=f"Updated alert {alert['origin']} → {alert['destination']} ({', '.join(updates.keys())})",
        metadata={'alert_id': str(alert['_id'])},
        ip_address=get_client_ip(request),
    )

    return jsonify({
        'message': 'Price alert updated.',
        'alert': serialize_doc(updated),
        'notification_sent': notification_sent,
        'notification_message': notification_message,
    }), 200


def delete_alert(alert_id):
    alert, err = _find_owned_alert(alert_id)
    if err:
        return err

    db = get_db()
    db.price_alerts.delete_one({'_id': alert['_id']})
    db.price_history.delete_many({'alert_id': str(alert['_id'])})
    log_user_activity(
        db=db,
        user=getattr(g, 'current_user', None),
        action='delete_alert',
        description=f"Deleted alert {alert['origin']} → {alert['destination']} ({alert['departure_date']})",
        metadata={'alert_id': str(alert['_id'])},
        ip_address=get_client_ip(request),
    )
    return jsonify({'message': 'Price alert deleted.'}), 200


def get_alert_history(alert_id):
    alert, err = _find_owned_alert(alert_id)
    if err:
        return err

    db = get_db()
    rows = list(db.price_history.find({'alert_id': str(alert['_id'])}).sort('recorded_at', 1))
    return jsonify({'history': [serialize_doc(r) for r in rows]}), 200


def trigger_alert_check(alert_id):
    alert, err = _find_owned_alert(alert_id)
    if err:
        return err
    data = request.get_json(silent=True) or {}
    override = data.get('observed_price')
    res = check_single_alert(alert, observed_price_override=override)
    log_user_activity(
        db=get_db(),
        user=getattr(g, 'current_user', None),
        action='check_price',
        description=f"Checked live price for {alert['origin']} → {alert['destination']} ({alert['departure_date']})",
        metadata={'alert_id': str(alert['_id']), 'checked': res.get('checked')},
        ip_address=get_client_ip(request),
    )
    return jsonify(res), 200
