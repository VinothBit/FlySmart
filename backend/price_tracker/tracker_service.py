import logging
from bson import ObjectId
from config.database import get_db
from config.settings import Config
from integrations.flight_provider import fetch_flight_offers, get_active_flight_mode
from integrations.google_flights_direct import google_flights_direct_client
from models.schemas import log_api_error, serialize_doc, utc_now
from notifications.dispatcher import dispatch_alert_notifications

logger = logging.getLogger(__name__)


def _determine_notification_type(previous_price, new_price, target_price):
    if new_price <= target_price:
        return 'TARGET_REACHED'

    if previous_price is None or previous_price <= 0:
        return None

    pct_change = ((new_price - previous_price) / previous_price) * 100.0
    threshold = Config.SIGNIFICANT_CHANGE_PERCENT

    if pct_change <= -threshold:
        return 'PRICE_DROP'
    if pct_change >= threshold:
        return 'PRICE_INCREASE'
    return None


def _is_duplicate_notification(alert, notification_type, new_price):
    last_type = alert.get('last_notified_type')
    last_price = alert.get('last_notified_price')
    if last_type == notification_type and last_price is not None:
        if abs(float(last_price) - float(new_price)) < 1.0:
            return True
    return False


def maybe_notify_alert(db, alert, previous_price, new_price):
    """Evaluate threshold/change rules and dispatch notifications when triggered."""
    if new_price is None or not alert.get('notification_enabled', True):
        return None, False, None
    if alert.get('alert_status', 'active') != 'active':
        return None, False, None

    target_price = float(alert['target_price'])
    notification_type = _determine_notification_type(
        float(previous_price) if previous_price is not None else None,
        float(new_price),
        target_price,
    )
    if not notification_type:
        return None, False, None

    if _is_duplicate_notification(alert, notification_type, new_price):
        return notification_type, False, None

    try:
        user = db.users.find_one({'_id': ObjectId(alert['user_id'])})
    except Exception:
        user = None

    if not user:
        return notification_type, False, None

    dispatch_res = dispatch_alert_notifications(
        db=db,
        user=user,
        alert=alert,
        notification_type=notification_type,
        previous_price=previous_price,
        current_price=float(new_price),
    )
    return notification_type, True, dispatch_res['message']


def extract_flight_metadata(search_res, fallback_currency='INR'):
    """Extract cheapest fare metadata and top live offers from a provider search response."""
    offers = search_res.get('offers', [])
    if not offers:
        return None
    sorted_offers = sorted(offers, key=lambda o: float(o['price']))
    cheapest = sorted_offers[0]
    curr = cheapest.get('currency', fallback_currency)
    first_origin = cheapest.get('origin')
    first_dest = cheapest.get('destination')
    dep_date = cheapest.get('departure_date')
    gf_url = (
        google_flights_direct_client.build_google_flights_url(first_origin, first_dest, dep_date, currency=curr)
        if first_origin and first_dest and dep_date
        else None
    )
    top_offers = [
        {
            'airline': o.get('airline'),
            'flight_number': o.get('flight_number'),
            'departure_time': o.get('departure_time'),
            'arrival_time': o.get('arrival_time'),
            'duration_minutes': o.get('duration_minutes'),
            'stops': o.get('stops'),
            'price': float(o['price']),
            'currency': o.get('currency', fallback_currency),
        }
        for o in sorted_offers[:8]
    ]
    return {
        'price': float(cheapest['price']),
        'currency': curr,
        'meta': {
            'airline': cheapest.get('airline'),
            'flight_number': cheapest.get('flight_number'),
            'departure_time': cheapest.get('departure_time'),
            'arrival_time': cheapest.get('arrival_time'),
            'duration_minutes': cheapest.get('duration_minutes'),
            'stops': cheapest.get('stops'),
            'data_source': search_res.get('mode'),
            'google_flights_url': gf_url,
            'available_flights': top_offers,
            'offers_count': len(sorted_offers),
        },
    }


def check_single_alert(alert, observed_price_override=None, db=None):
    """Fetch updated fare for an alert, store price history, and trigger notifications if conditions match."""
    db = db or get_db()
    alert_id = alert['_id']
    now = utc_now()

    cheapest_meta = {}
    if observed_price_override is not None:
        new_price = float(observed_price_override)
        currency = alert.get('currency', 'INR')
    else:
        try:
            search_res = fetch_flight_offers(
                origin=alert['origin'],
                destination=alert['destination'],
                departure_date=alert['departure_date'],
                passengers=1,
                cabin_class='economy',
                price_jitter=(get_active_flight_mode() == 'mock'),
            )
            extracted = extract_flight_metadata(
                search_res,
                fallback_currency=alert.get('currency', 'INR'),
            )
            if not extracted:
                return {'checked': False, 'reason': 'no_offers'}
            new_price = extracted['price']
            currency = extracted['currency']
            cheapest_meta = extracted['meta']
            if not cheapest_meta.get('google_flights_url'):
                cheapest_meta['google_flights_url'] = google_flights_direct_client.build_google_flights_url(
                    alert['origin'], alert['destination'], alert['departure_date'], currency=currency
                )
        except Exception as exc:
            logger.error('Price check failed for alert %s: %s', alert_id, exc)
            log_api_error(db, 'price_tracker', str(exc), {'alert_id': str(alert_id)})
            return {'checked': False, 'error': str(exc)}

    previous_price = alert.get('current_price')

    # Store timestamped price observation
    db.price_history.insert_one({
        'alert_id': str(alert_id),
        'observed_price': new_price,
        'currency': currency,
        'recorded_at': now,
    })

    effective_alert = {**alert}
    for meta_key, meta_val in cheapest_meta.items():
        if meta_val is not None:
            effective_alert[meta_key] = meta_val

    notification_type, notification_sent, notification_message = maybe_notify_alert(
        db=db,
        alert=effective_alert,
        previous_price=previous_price,
        new_price=new_price,
    )

    update_fields = {
        'previous_price': previous_price,
        'current_price': new_price,
        'currency': currency,
        'last_checked_at': now,
    }
    for meta_key, meta_val in cheapest_meta.items():
        if meta_val is not None:
            update_fields[meta_key] = meta_val
    if notification_sent:
        update_fields['last_notified_price'] = new_price
        update_fields['last_notified_type'] = notification_type

    db.price_alerts.update_one({'_id': alert_id}, {'$set': update_fields})
    updated_alert = db.price_alerts.find_one({'_id': alert_id})

    return {
        'checked': True,
        'observed_price': new_price,
        'previous_price': previous_price,
        'notification_type': notification_type,
        'notification_sent': notification_sent,
        'notification_message': notification_message,
        'alert': serialize_doc(updated_alert),
    }


def run_price_check_cycle(db=None):
    """Scheduled cycle checking all active alerts with rate-limit-friendly error isolation."""
    db = db or get_db()
    active_alerts = list(
        db.price_alerts.find({'alert_status': 'active', 'notification_enabled': True})
    )
    results = []
    for alert in active_alerts:
        res = check_single_alert(alert, db=db)
        results.append(res)
    logger.info('Price check cycle complete: %d alerts processed.', len(results))
    return results
