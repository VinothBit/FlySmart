from datetime import datetime, timezone
from bson import ObjectId


def utc_now():
    return datetime.now(timezone.utc)


def utc_iso(dt=None):
    target = dt or utc_now()
    if isinstance(target, str):
        return target
    return target.isoformat()


def _serialize_value(val):
    if isinstance(val, ObjectId):
        return str(val)
    if isinstance(val, datetime):
        return val.isoformat()
    if isinstance(val, dict):
        return serialize_doc(val)
    if isinstance(val, list):
        return [_serialize_value(item) for item in val]
    return val


def serialize_doc(doc, exclude_fields=None):
    if not doc:
        return None
    excluded = set(exclude_fields or [])
    result = {}
    for key, val in doc.items():
        if key in excluded:
            continue
        if key == '_id':
            result['id'] = str(val)
            continue
        result[key] = _serialize_value(val)
    return result


def serialize_user(doc):
    data = serialize_doc(doc, exclude_fields={'password_hash', 'reset_token_hash', 'reset_token_expires'})
    if data and 'user_id' not in data:
        data['user_id'] = data.get('id')
    return data


def default_notification_preferences():
    return {
        'email_enabled': True,
        'telegram_enabled': True,
        'in_app_enabled': True,
        'telegram_chat_id': '',
    }


def log_api_error(db, service, message, details=None):
    try:
        db.api_errors.insert_one({
            'service': service,
            'message': str(message),
            'details': details or {},
            'created_at': utc_now(),
        })
    except Exception:
        pass
