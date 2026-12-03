from datetime import datetime, timedelta, timezone
from functools import wraps
import jwt
from bson import ObjectId
from flask import g, jsonify, request
from config.database import get_db
from config.settings import Config


def create_access_token(user_id, role='user'):
    now = datetime.now(timezone.utc)
    payload = {
        'sub': str(user_id),
        'role': role,
        'iat': now,
        'exp': now + timedelta(hours=Config.JWT_ACCESS_TOKEN_EXPIRES_HOURS),
    }
    return jwt.encode(payload, Config.JWT_SECRET_KEY, algorithm='HS256')


def decode_access_token(token):
    return jwt.decode(token, Config.JWT_SECRET_KEY, algorithms=['HS256'])


def _extract_bearer_token():
    auth_header = request.headers.get('Authorization', '')
    if auth_header.startswith('Bearer '):
        return auth_header.split(' ', 1)[1].strip()
    return None


def jwt_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        token = _extract_bearer_token()
        if not token:
            return jsonify({'error': 'Authentication token is required.'}), 401
        try:
            payload = decode_access_token(token)
        except jwt.ExpiredSignatureError:
            return jsonify({'error': 'Authentication token has expired.'}), 401
        except jwt.InvalidTokenError:
            return jsonify({'error': 'Invalid authentication token.'}), 401

        db = get_db()
        try:
            user = db.users.find_one({'_id': ObjectId(payload['sub'])})
        except Exception:
            user = None

        if not user:
            return jsonify({'error': 'User account not found.'}), 401
        if user.get('is_active') is False:
            return jsonify({'error': 'Account is suspended. Contact support.'}), 403

        g.current_user = user
        g.current_user_id = str(user['_id'])
        return fn(*args, **kwargs)

    return wrapper


def admin_required(fn):
    @wraps(fn)
    @jwt_required
    def wrapper(*args, **kwargs):
        if g.current_user.get('role') != 'admin':
            return jsonify({'error': 'Admin privileges required.'}), 403
        return fn(*args, **kwargs)

    return wrapper
