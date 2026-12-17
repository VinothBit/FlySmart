from datetime import datetime, timezone
from bson import ObjectId


def utc_now():
    return datetime.now(timezone.utc)


def utc_iso(dt=None):
    target = dt or utc_now()
    if isinstance(target, str):
        return target
    if target.tzinfo is None:
        target = target.replace(tzinfo=timezone.utc)
    return target.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')


def _serialize_value(val):
    if isinstance(val, ObjectId):
        return str(val)
    if isinstance(val, datetime):
        if val.tzinfo is None:
            val = val.replace(tzinfo=timezone.utc)
        return val.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')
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
    data = serialize_doc(
        doc,
        exclude_fields={
            'password_hash',
            'reset_token_hash',
            'reset_token_expires',
            'admin_otp_hash',
            'admin_otp_expires',
            'login_otp_hash',
            'login_otp_expires',
        },
    )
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


def get_client_ip(req):
    if not req:
        return ''
    return req.headers.get('X-Forwarded-For', req.remote_addr or '').split(',')[0].strip()


def log_user_activity(db, user, action, description, metadata=None, ip_address='', now=None):
    """Record a user activity event and update last_active_at/last_action on the user."""
    if not user:
        return
    try:
        ts = now or utc_now()
        uid = str(user['_id']) if user.get('_id') else user.get('user_id', '')
        db.user_activity.insert_one({
            'user_id': uid,
            'user_name': user.get('name', ''),
            'user_email': user.get('email', ''),
            'user_role': user.get('role', 'user'),
            'action': action,
            'description': description,
            'metadata': metadata or {},
            'ip_address': ip_address,
            'created_at': ts,
        })
        if user.get('_id'):
            db.users.update_one(
                {'_id': user['_id']},
                {'$set': {'last_active_at': ts, 'last_action': description, 'updated_at': ts}},
            )
    except Exception:
        pass
