from bson import ObjectId
from config.database import get_db
from integrations.airline_links import get_airline_url
from models.schemas import default_notification_preferences, utc_now
from notifications.email_service import send_email_notification
from notifications.telegram_service import send_telegram_message

AIRPORT_CITIES = {
    'MAA': 'Chennai',
    'DEL': 'Delhi',
    'BOM': 'Mumbai',
    'BLR': 'Bengaluru',
    'HYD': 'Hyderabad',
    'CCU': 'Kolkata',
    'COK': 'Kochi',
    'GOI': 'Goa',
    'GOX': 'Goa',
    'PNQ': 'Pune',
    'AMD': 'Ahmedabad',
    'CJB': 'Coimbatore',
    'IXM': 'Madurai',
    'TRZ': 'Tiruchirappalli',
    'TCR': 'Thoothukudi',
    'SXV': 'Salem',
    'TRV': 'Thiruvananthapuram',
    'CCJ': 'Kozhikode',
    'CNN': 'Kannur',
    'IXE': 'Mangaluru',
    'MYQ': 'Mysuru',
    'VGA': 'Vijayawada',
    'VTZ': 'Visakhapatnam',
    'TIR': 'Tirupati',
    'BBI': 'Bhubaneswar',
    'PAT': 'Patna',
    'IXR': 'Ranchi',
    'VNS': 'Varanasi',
    'LKO': 'Lucknow',
    'JAI': 'Jaipur',
    'UDR': 'Udaipur',
    'IXC': 'Chandigarh',
    'ATQ': 'Amritsar',
    'SXR': 'Srinagar',
    'DED': 'Dehradun',
    'GAU': 'Guwahati',
    'IXB': 'Bagdogra',
    'NAG': 'Nagpur',
    'IDR': 'Indore',
    'BHO': 'Bhopal',
    'RPR': 'Raipur',
    'STV': 'Surat',
    'BDQ': 'Vadodara',
    'IXZ': 'Port Blair',
    'CMB': 'Colombo',
    'MLE': 'Malé',
    'KTM': 'Kathmandu',
    'DAC': 'Dhaka',
    'DXB': 'Dubai',
    'AUH': 'Abu Dhabi',
    'SHJ': 'Sharjah',
    'DOH': 'Doha',
    'MCT': 'Muscat',
    'RUH': 'Riyadh',
    'JED': 'Jeddah',
    'KWI': 'Kuwait City',
    'BAH': 'Manama',
    'IST': 'Istanbul',
    'SIN': 'Singapore',
    'KUL': 'Kuala Lumpur',
    'BKK': 'Bangkok',
    'HKT': 'Phuket',
    'HAN': 'Hanoi',
    'SGN': 'Ho Chi Minh City',
    'DPS': 'Bali',
    'HKG': 'Hong Kong',
    'NRT': 'Tokyo',
    'HND': 'Tokyo',
    'ICN': 'Seoul',
    'LHR': 'London',
    'LGW': 'London',
    'FRA': 'Frankfurt',
    'CDG': 'Paris',
    'AMS': 'Amsterdam',
    'ZRH': 'Zurich',
    'FCO': 'Rome',
    'JFK': 'New York',
    'EWR': 'Newark',
    'SFO': 'San Francisco',
    'LAX': 'Los Angeles',
    'ORD': 'Chicago',
    'YYZ': 'Toronto',
    'SYD': 'Sydney',
    'MEL': 'Melbourne',
}


def format_money(amount, currency='INR'):
    val = int(round(float(amount)))
    symbol = {'INR': '₹', 'USD': '$', 'EUR': '€', 'GBP': '£'}.get(currency, f'{currency} ')
    if currency == 'INR':
        # Format standard Indian grouping or comma separation cleanly
        return f'{symbol}{val:,}'
    return f'{symbol}{val:,}'


def _format_flight_label(alert):
    if not alert:
        return ''
    parts = []
    airline = alert.get('airline')
    flight_num = alert.get('flight_number')
    if airline and flight_num:
        parts.append(f'{airline} ({flight_num})')
    elif airline or flight_num:
        parts.append(airline or flight_num)

    dep = alert.get('departure_time')
    arr = alert.get('arrival_time')
    if dep and 'T' in str(dep):
        dep_t = str(dep).split('T')[1][:5]
        arr_t = str(arr).split('T')[1][:5] if arr and 'T' in str(arr) else None
        parts.append(f'{dep_t} → {arr_t}' if arr_t else f'Dep {dep_t}')

    dep_date = alert.get('departure_date')
    if dep_date:
        parts.append(f'on {dep_date}')
    return f" [{', '.join(parts)}]" if parts else ''


def build_alert_message(notification_type, origin, destination, previous_price, current_price, currency='INR', alert=None):
    origin_name = AIRPORT_CITIES.get(origin, origin)
    dest_name = AIRPORT_CITIES.get(destination, destination)
    prev_fmt = format_money(previous_price, currency) if previous_price is not None else ''
    curr_fmt = format_money(current_price, currency)
    flight_label = _format_flight_label(alert)

    if notification_type == 'TARGET_REACHED':
        return (
            f'Your target price has been reached! {origin_name} to {dest_name} '
            f'is now available at {curr_fmt}{flight_label}.'
        )
    if notification_type == 'PRICE_DROP':
        savings = max(0, float(previous_price or current_price) - float(current_price))
        sav_fmt = format_money(savings, currency)
        return (
            f'Good news! Your {origin_name} to {dest_name} flight price has dropped '
            f'from {prev_fmt} to {curr_fmt}{flight_label}. You could save {sav_fmt}.'
        )
    if notification_type == 'PRICE_INCREASE':
        return (
            f'The tracked flight price has increased. Previous price: {prev_fmt}. '
            f'Current price: {curr_fmt}{flight_label}.'
        )
    return f'Price update for {origin_name} to {dest_name}: {curr_fmt}{flight_label}.'


def dispatch_alert_notifications(db, user, alert, notification_type, previous_price, current_price):
    """Dispatch enabled notification channels and store in-app/delivery records."""
    currency = alert.get('currency', 'INR')
    airline_url = alert.get('airline_url') or get_airline_url(
        alert.get('airline'), alert.get('flight_number')
    )
    action_label = f"Book on {alert['airline']}" if alert.get('airline') else 'Visit Airline Website'
    message = build_alert_message(
        notification_type=notification_type,
        origin=alert['origin'],
        destination=alert['destination'],
        previous_price=previous_price,
        current_price=current_price,
        currency=currency,
        alert=alert,
    )

    prefs = user.get('notification_preferences') or default_notification_preferences()
    user_id = str(user['_id'])
    alert_id = str(alert['_id'])
    now = utc_now()
    dispatched = []

    if prefs.get('in_app_enabled', True):
        doc = {
            'user_id': user_id,
            'alert_id': alert_id,
            'notification_type': notification_type,
            'message': message,
            'airline_url': airline_url,
            'delivery_channel': 'in_app',
            'delivery_status': 'delivered',
            'read_status': False,
            'created_at': now,
        }
        db.notifications.insert_one(doc)
        dispatched.append(doc)

    if prefs.get('telegram_enabled', True):
        tg_res = send_telegram_message(prefs.get('telegram_chat_id'), message)
        doc = {
            'user_id': user_id,
            'alert_id': alert_id,
            'notification_type': notification_type,
            'message': message,
            'delivery_channel': 'telegram',
            'delivery_status': tg_res['status'],
            'read_status': False,
            'created_at': now,
        }
        db.notifications.insert_one(doc)
        dispatched.append(doc)

    if prefs.get('email_enabled', True):
        subject = f"FlySmart Alert: {alert['origin']} → {alert['destination']} ({notification_type.replace('_', ' ').title()})"
        email_res = send_email_notification(
            user.get('email'),
            subject,
            message,
            cta_url=airline_url,
            cta_label=action_label,
        )
        doc = {
            'user_id': user_id,
            'alert_id': alert_id,
            'notification_type': notification_type,
            'message': message,
            'delivery_channel': 'email',
            'delivery_status': email_res['status'],
            'read_status': False,
            'created_at': now,
        }
        db.notifications.insert_one(doc)
        dispatched.append(doc)

    return {'message': message, 'dispatched_count': len(dispatched)}
