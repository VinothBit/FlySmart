import hashlib
import secrets
from datetime import timedelta
from bson import ObjectId
from flask import g, jsonify, request
from config.database import get_db
from config.settings import Config
from middleware.auth_middleware import create_access_token
from middleware.validators import validate_email
from models.schemas import default_notification_preferences, serialize_user, utc_now
from notifications.email_service import send_email_notification
from services.password_service import hash_password, verify_password


def _record_auth_event(db, user, event_type, now=None):
    """Persist login/register/logout audit record and update user session fields."""
    ts = now or utc_now()
    ip_addr = request.headers.get('X-Forwarded-For', request.remote_addr or '').split(',')[0].strip()
    user_agent = (request.headers.get('User-Agent') or '')[:160]
    db.auth_logs.insert_one({
        'user_id': str(user['_id']),
        'name': user.get('name', ''),
        'email': user.get('email', ''),
        'role': user.get('role', 'user'),
        'event': event_type,
        'ip_address': ip_addr,
        'user_agent': user_agent,
        'created_at': ts,
    })

    if event_type == 'logout':
        db.users.update_one(
            {'_id': user['_id']},
            {'$set': {'last_logout_at': ts, 'is_online': False, 'updated_at': ts}},
        )
    else:
        db.users.update_one(
            {'_id': user['_id']},
            {
                '$set': {'last_login_at': ts, 'is_online': True, 'updated_at': ts},
                '$inc': {'login_count': 1},
            },
        )


def register_user():
    data = request.get_json(silent=True) or {}
    name = (data.get('name') or '').strip()
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    phone = (data.get('phone') or '').strip()

    if not name or len(name) < 2:
        return jsonify({'error': 'Name must be at least 2 characters.'}), 400
    if not validate_email(email):
        return jsonify({'error': 'Valid email address is required.'}), 400
    if len(password) < 8:
        return jsonify({'error': 'Password must be at least 8 characters.'}), 400

    db = get_db()
    if db.users.find_one({'email': email}):
        return jsonify({'error': 'An account with this email already exists.'}), 409

    password_hash = hash_password(password)
    now = utc_now()
    user_doc = {
        'name': name,
        'email': email,
        'password_hash': password_hash,
        'phone': phone,
        'role': 'user',
        'is_active': True,
        'last_logout_at': None,
        'notification_preferences': default_notification_preferences(),
        'created_at': now,
        'updated_at': now,
    }
    inserted = db.users.insert_one(user_doc)
    user_doc['_id'] = inserted.inserted_id
    db.users.update_one({'_id': inserted.inserted_id}, {'$set': {'user_id': str(inserted.inserted_id)}})
    _record_auth_event(db, user_doc, 'register', now=now)
    user_doc = db.users.find_one({'_id': inserted.inserted_id}) or user_doc

    token = create_access_token(inserted.inserted_id, role='user')
    return jsonify({
        'message': 'Registration successful.',
        'token': token,
        'user': serialize_user(user_doc),
    }), 201


def login_user():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''

    if not validate_email(email) or not password:
        return jsonify({'error': 'Email and password are required.'}), 400

    db = get_db()
    user = db.users.find_one({'email': email})
    if not user:
        return jsonify({'error': 'Invalid email or password.'}), 401

    if user.get('is_active') is False:
        return jsonify({'error': 'Account is suspended. Contact administrator.'}), 403

    stored_hash = user.get('password_hash', '')
    if not verify_password(password, stored_hash):
        return jsonify({'error': 'Invalid email or password.'}), 401

    _record_auth_event(db, user, 'login')
    updated_user = db.users.find_one({'_id': user['_id']}) or user
    token = create_access_token(user['_id'], role=user.get('role', 'user'))
    return jsonify({
        'message': 'Login successful.',
        'token': token,
        'user': serialize_user(updated_user),
    }), 200


def logout_user():
    db = get_db()
    user = getattr(g, 'current_user', None)
    if user:
        _record_auth_event(db, user, 'logout')
    return jsonify({'message': 'Logged out successfully.'}), 200


def forgot_password():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    if not validate_email(email):
        return jsonify({'error': 'Valid email address is required.'}), 400

    db = get_db()
    user = db.users.find_one({'email': email})
    response_payload = {
        'message': 'If an account exists for that email, a password reset token has been generated.'
    }

    if user:
        raw_token = secrets.token_urlsafe(24)
        token_hash = hashlib.sha256(raw_token.encode('utf-8')).hexdigest()
        expires_at = utc_now() + timedelta(minutes=30)
        db.users.update_one(
            {'_id': user['_id']},
            {'$set': {'reset_token_hash': token_hash, 'reset_token_expires': expires_at}},
        )

        frontend_origin = 'https://flysmart-web.onrender.com'
        for origin in Config.CORS_ORIGINS:
            if origin.startswith('https://'):
                frontend_origin = origin.rstrip('/')
                break
        if Config.FLASK_ENV != 'production' and Config.CORS_ORIGINS:
            frontend_origin = Config.CORS_ORIGINS[0].rstrip('/')

        reset_url = f'{frontend_origin}/reset-password?token={raw_token}'
        send_email_notification(
            to_email=user['email'],
            subject='FlySmart Password Reset Request',
            message=(
                f"Hi {user.get('name') or 'Traveler'}, click the button below to reset your FlySmart password "
                f"(link expires in 30 minutes), or paste this reset token: {raw_token}"
            ),
            cta_url=reset_url,
            cta_label='Reset Password',
        )

        # Expose dev token only outside production so local/test resets work cleanly without email
        if Config.FLASK_ENV != 'production':
            response_payload['dev_reset_token'] = raw_token

    return jsonify(response_payload), 200


def reset_password():
    data = request.get_json(silent=True) or {}
    raw_token = (data.get('token') or '').strip()
    new_password = data.get('new_password') or ''

    if not raw_token:
        return jsonify({'error': 'Reset token is required.'}), 400
    if len(new_password) < 8:
        return jsonify({'error': 'New password must be at least 8 characters.'}), 400

    token_hash = hashlib.sha256(raw_token.encode('utf-8')).hexdigest()
    db = get_db()
    user = db.users.find_one({'reset_token_hash': token_hash})

    if not user:
        return jsonify({'error': 'Invalid or expired reset token.'}), 400

    expires = user.get('reset_token_expires')
    now = utc_now()
    if expires:
        if expires.tzinfo is None:
            from datetime import timezone
            expires = expires.replace(tzinfo=timezone.utc)
        if expires < now:
            return jsonify({'error': 'Reset token has expired.'}), 400

    new_hash = hash_password(new_password)
    db.users.update_one(
        {'_id': user['_id']},
        {
            '$set': {'password_hash': new_hash, 'updated_at': now},
            '$unset': {'reset_token_hash': '', 'reset_token_expires': ''},
        },
    )
    return jsonify({'message': 'Password has been reset successfully.'}), 200


def get_me():
    return jsonify({'user': serialize_user(g.current_user)}), 200


def update_profile():
    data = request.get_json(silent=True) or {}
    updates = {'updated_at': utc_now()}

    if 'name' in data:
        name = (data.get('name') or '').strip()
        if len(name) < 2:
            return jsonify({'error': 'Name must be at least 2 characters.'}), 400
        updates['name'] = name

    if 'phone' in data:
        updates['phone'] = (data.get('phone') or '').strip()

    if 'notification_preferences' in data and isinstance(data['notification_preferences'], dict):
        current_prefs = g.current_user.get('notification_preferences') or default_notification_preferences()
        incoming = data['notification_preferences']
        updates['notification_preferences'] = {
            'email_enabled': bool(incoming.get('email_enabled', current_prefs.get('email_enabled', True))),
            'telegram_enabled': bool(incoming.get('telegram_enabled', current_prefs.get('telegram_enabled', True))),
            'in_app_enabled': bool(incoming.get('in_app_enabled', current_prefs.get('in_app_enabled', True))),
            'telegram_chat_id': str(incoming.get('telegram_chat_id', current_prefs.get('telegram_chat_id', ''))).strip(),
        }

    db = get_db()
    db.users.update_one({'_id': ObjectId(g.current_user_id)}, {'$set': updates})
    updated = db.users.find_one({'_id': ObjectId(g.current_user_id)})
    return jsonify({'message': 'Profile updated.', 'user': serialize_user(updated)}), 200
