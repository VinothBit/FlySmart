import hashlib
import secrets
from datetime import timedelta, timezone
import requests
from bson import ObjectId
from flask import g, jsonify, request
from config.database import get_db
from config.settings import Config
from middleware.auth_middleware import create_access_token
from middleware.validators import validate_email
from models.schemas import (
    default_notification_preferences,
    get_client_ip,
    log_user_activity,
    serialize_user,
    utc_iso,
    utc_now,
)
from notifications.email_service import send_email_notification
from services.password_service import hash_password, verify_password

ADMIN_MAX_FAILED_ATTEMPTS = 5
ADMIN_LOCKOUT_MINUTES = 15
OTP_EXPIRES_MINUTES = 2


def _ensure_utc(dt):
    if not dt:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _record_auth_event(db, user, event_type, now=None, details=None):
    """Persist login/register/logout/security audit record and update user session fields."""
    ts = now or utc_now()
    ip_addr = get_client_ip(request)
    user_agent = (request.headers.get('User-Agent') or '')[:160]
    log_doc = {
        'user_id': str(user['_id']),
        'name': user.get('name', ''),
        'email': user.get('email', ''),
        'role': user.get('role', 'user'),
        'event': event_type,
        'ip_address': ip_addr,
        'user_agent': user_agent,
        'created_at': ts,
    }
    if details:
        log_doc['details'] = details
    db.auth_logs.insert_one(log_doc)

    if event_type == 'logout':
        db.users.update_one(
            {'_id': user['_id']},
            {'$set': {'last_logout_at': ts, 'is_online': False, 'updated_at': ts}},
        )
    elif event_type in ('register', 'login', 'admin_login'):
        db.users.update_one(
            {'_id': user['_id']},
            {
                '$set': {
                    'last_login_at': ts,
                    'last_login_ip': ip_addr,
                    'is_online': True,
                    'failed_admin_attempts': 0,
                    'admin_locked_until': None,
                    'updated_at': ts,
                },
                '$inc': {'login_count': 1},
            },
        )
    else:
        # Security audit event only (failed/denied/lockout/otp)
        return

    labels = {
        'register': 'Created FlySmart account',
        'login': 'Signed in to FlySmart',
        'admin_login': 'Signed in to Admin Command Portal',
        'logout': 'Signed out of FlySmart',
    }
    log_user_activity(
        db=db,
        user=user,
        action=event_type,
        description=labels.get(event_type, event_type),
        ip_address=ip_addr,
        now=ts,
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
    if not stored_hash and user.get('auth_provider') == 'google':
        return jsonify({
            'error': 'This account uses Google Sign-In. Please click Continue with Google (or use Forgot Password to set a password).'
        }), 401
    if not verify_password(password, stored_hash):
        return jsonify({'error': 'Invalid email or password.'}), 401

    now = utc_now()
    is_admin_2fa = user.get('role') == 'admin' and user.get('admin_two_factor_enabled', True)
    needs_otp = bool(user.get('two_factor_enabled', False)) or is_admin_2fa or bool(data.get('require_otp', False))
    if needs_otp:
        return _issue_email_otp(
            db=db,
            user=user,
            now=now,
            hash_field='login_otp_hash',
            expires_field='login_otp_expires',
            event_type='login_otp_sent',
            subject='FlySmart Sign-In — Verification Code (OTP)',
            portal_label='FlySmart Sign-In',
        )

    _record_auth_event(db, user, 'login', now=now)
    updated_user = db.users.find_one({'_id': user['_id']}) or user
    token = create_access_token(user['_id'], role=user.get('role', 'user'))
    return jsonify({
        'message': 'Login successful.',
        'token': token,
        'user': serialize_user(updated_user),
    }), 200


def verify_login_otp():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    otp = (data.get('otp') or '').strip()

    if not validate_email(email) or len(otp) != 6 or not otp.isdigit():
        return jsonify({'error': 'Valid email and 6-digit verification code are required.'}), 400

    db = get_db()
    now = utc_now()
    user = db.users.find_one({'email': email})
    if not user:
        return jsonify({'error': 'Invalid verification request.'}), 401

    if user.get('is_active') is False:
        return jsonify({'error': 'Account is suspended. Contact administrator.'}), 403

    ok, err_msg = _verify_otp_fields(user, otp, now, 'login_otp_hash', 'login_otp_expires')
    if not ok:
        _record_auth_event(db, user, 'login_otp_failed', now=now, details=err_msg)
        return jsonify({'error': err_msg}), 401

    db.users.update_one(
        {'_id': user['_id']},
        {'$unset': {'login_otp_hash': '', 'login_otp_expires': ''}},
    )
    _record_auth_event(db, user, 'login', now=now)
    updated_user = db.users.find_one({'_id': user['_id']}) or user
    token = create_access_token(user['_id'], role=user.get('role', 'user'))
    return jsonify({
        'message': 'Login verified.',
        'token': token,
        'user': serialize_user(updated_user),
    }), 200


def get_google_config():
    client_id = Config.GOOGLE_CLIENT_ID
    return jsonify({'client_id': client_id, 'enabled': bool(client_id)}), 200


def google_login_user():
    if not Config.GOOGLE_CLIENT_ID:
        return jsonify({'error': 'Google Sign-In is not configured on the server (GOOGLE_CLIENT_ID missing).'}), 503

    data = request.get_json(silent=True) or {}
    credential = (data.get('credential') or '').strip()
    if not credential:
        return jsonify({'error': 'Google ID token (credential) is required.'}), 400

    try:
        resp = requests.get(
            'https://oauth2.googleapis.com/tokeninfo',
            params={'id_token': credential},
            timeout=10,
        )
    except Exception:
        return jsonify({'error': 'Could not reach Google authentication service.'}), 502

    if resp.status_code != 200:
        return jsonify({'error': 'Invalid or expired Google credential.'}), 401

    token_info = resp.json() or {}
    if token_info.get('aud') != Config.GOOGLE_CLIENT_ID:
        return jsonify({'error': 'Google credential audience mismatch.'}), 401
    if token_info.get('iss') not in ('accounts.google.com', 'https://accounts.google.com'):
        return jsonify({'error': 'Invalid Google token issuer.'}), 401
    if str(token_info.get('email_verified', '')).lower() != 'true':
        return jsonify({'error': 'Google email address must be verified.'}), 401

    email = (token_info.get('email') or '').strip().lower()
    if not validate_email(email):
        return jsonify({'error': 'Google account did not provide a valid email.'}), 400

    name = (token_info.get('name') or email.split('@')[0]).strip()
    google_sub = (token_info.get('sub') or '').strip()
    avatar_url = (token_info.get('picture') or '').strip()

    db = get_db()
    now = utc_now()
    user = db.users.find_one({'email': email})

    if user:
        if user.get('is_active') is False:
            return jsonify({'error': 'Account is suspended. Contact administrator.'}), 403
        profile_updates = {'updated_at': now}
        if google_sub and not user.get('google_sub'):
            profile_updates['google_sub'] = google_sub
        if avatar_url:
            profile_updates['avatar_url'] = avatar_url
        if not user.get('name') and name:
            profile_updates['name'] = name
        db.users.update_one({'_id': user['_id']}, {'$set': profile_updates})
        _record_auth_event(db, user, 'login', now=now)
        updated_user = db.users.find_one({'_id': user['_id']}) or user
        token = create_access_token(user['_id'], role=user.get('role', 'user'))
        return jsonify({
            'message': 'Google sign-in successful.',
            'token': token,
            'user': serialize_user(updated_user),
        }), 200

    user_doc = {
        'name': name,
        'email': email,
        'password_hash': '',
        'phone': '',
        'role': 'user',
        'auth_provider': 'google',
        'google_sub': google_sub,
        'avatar_url': avatar_url,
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
    created_user = db.users.find_one({'_id': inserted.inserted_id}) or user_doc

    token = create_access_token(inserted.inserted_id, role='user')
    return jsonify({
        'message': 'Google sign-in successful.',
        'token': token,
        'user': serialize_user(created_user),
    }), 201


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

    expires = _ensure_utc(user.get('reset_token_expires'))
    now = utc_now()
    if expires and expires < now:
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
    log_user_activity(
        db=db,
        user=updated,
        action='update_profile',
        description='Updated profile / notification preferences',
        ip_address=get_client_ip(request),
    )
    updated = db.users.find_one({'_id': ObjectId(g.current_user_id)})
    return jsonify({'message': 'Profile updated.', 'user': serialize_user(updated)}), 200


def _check_admin_lockout(user, now):
    locked_until = _ensure_utc(user.get('admin_locked_until'))
    if locked_until and locked_until > now:
        mins_left = max(1, int((locked_until - now).total_seconds() // 60) + 1)
        return jsonify({
            'error': f'Too many failed attempts. Admin access is locked for {mins_left} more minute(s).',
            'locked_until': utc_iso(locked_until),
            'attempts_remaining': 0,
        }), 423
    return None


def _record_admin_failure(db, user, event_type, now, reason):
    failed = int(user.get('failed_admin_attempts') or 0) + 1
    updates = {'failed_admin_attempts': failed, 'updated_at': now}
    if failed >= ADMIN_MAX_FAILED_ATTEMPTS:
        locked_until = now + timedelta(minutes=ADMIN_LOCKOUT_MINUTES)
        updates['admin_locked_until'] = locked_until
        db.users.update_one({'_id': user['_id']}, {'$set': updates})
        _record_auth_event(db, user, 'admin_lockout', now=now, details=reason)
        return jsonify({
            'error': f'Too many failed attempts. Admin portal locked for {ADMIN_LOCKOUT_MINUTES} minutes.',
            'locked_until': utc_iso(locked_until),
            'attempts_remaining': 0,
        }), 423

    db.users.update_one({'_id': user['_id']}, {'$set': updates})
    _record_auth_event(db, user, event_type, now=now, details=reason)
    remaining = ADMIN_MAX_FAILED_ATTEMPTS - failed
    return jsonify({
        'error': f'{reason} {remaining} attempt(s) remaining before {ADMIN_LOCKOUT_MINUTES}-minute lockout.',
        'attempts_remaining': remaining,
    }), 401


def _issue_email_otp(db, user, now, hash_field, expires_field, event_type, subject, portal_label):
    otp_code = f'{secrets.randbelow(1000000):06d}'
    otp_hash = hashlib.sha256(otp_code.encode('utf-8')).hexdigest()
    expires_at = now + timedelta(minutes=OTP_EXPIRES_MINUTES)
    db.users.update_one(
        {'_id': user['_id']},
        {
            '$set': {
                hash_field: otp_hash,
                expires_field: expires_at,
                'failed_admin_attempts': 0,
                'admin_locked_until': None,
                'updated_at': now,
            }
        },
    )
    _record_auth_event(db, user, event_type, now=now)
    email_res = send_email_notification(
        to_email=user['email'],
        subject=subject,
        message=(
            f"Your {portal_label} 6-digit verification code is: {otp_code}. "
            f"This code expires in {OTP_EXPIRES_MINUTES} minutes. "
            "If you did not attempt this sign-in, change your password immediately."
        ),
        include_dashboard_cta=False,
    )
    if Config.FLASK_ENV == 'production' and not email_res.get('sent'):
        return jsonify({
            'error': 'Could not send OTP verification email. Please check email webhook settings or try again.',
        }), 503
    payload = {
        'requires_otp': True,
        'email': user['email'],
        'otp_expires_minutes': OTP_EXPIRES_MINUTES,
        'message': f'Verification code sent to {user["email"]}.',
    }
    if Config.FLASK_ENV != 'production':
        payload['dev_otp'] = otp_code
    return jsonify(payload), 200


def _verify_otp_fields(user, otp, now, hash_field, expires_field):
    otp_hash = user.get(hash_field)
    expires = _ensure_utc(user.get(expires_field))
    if not otp_hash or not expires or expires < now:
        return False, 'Verification code expired or missing. Please request a new code.'
    if hashlib.sha256(otp.encode('utf-8')).hexdigest() != otp_hash:
        return False, 'Invalid 2FA verification code.'
    return True, ''


def _complete_admin_login(db, user, now):
    prev_login_at = _ensure_utc(user.get('last_login_at'))
    prev_failed = int(user.get('failed_admin_attempts') or 0)
    db.users.update_one(
        {'_id': user['_id']},
        {'$unset': {'admin_otp_hash': '', 'admin_otp_expires': ''}},
    )
    _record_auth_event(db, user, 'admin_login', now=now)
    updated_user = db.users.find_one({'_id': user['_id']}) or user
    token = create_access_token(user['_id'], role='admin')
    return jsonify({
        'message': 'Admin authentication verified.',
        'token': token,
        'user': serialize_user(updated_user),
        'security_summary': {
            'previous_login_at': utc_iso(prev_login_at) if prev_login_at else None,
            'cleared_failed_attempts': prev_failed,
            'ip_address': get_client_ip(request),
            'two_factor_enabled': bool(updated_user.get('admin_two_factor_enabled', True)),
        },
    }), 200


def admin_login():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    require_otp = bool(data.get('require_otp', False))

    if not validate_email(email) or not password:
        return jsonify({'error': 'Administrator email and password are required.'}), 400

    db = get_db()
    now = utc_now()
    user = db.users.find_one({'email': email})
    if not user:
        return jsonify({'error': 'Invalid administrator credentials.'}), 401

    if user.get('role') != 'admin':
        _record_auth_event(db, user, 'admin_login_denied', now=now, details='Non-admin attempted admin portal')
        return jsonify({'error': 'Access denied: administrator privileges are required for this portal.'}), 403

    if user.get('is_active') is False:
        return jsonify({'error': 'Administrator account is suspended.'}), 403

    locked_resp = _check_admin_lockout(user, now)
    if locked_resp:
        return locked_resp

    stored_hash = user.get('password_hash', '')
    if not stored_hash or not verify_password(password, stored_hash):
        return _record_admin_failure(db, user, 'admin_login_failed', now, 'Invalid administrator credentials.')

    if user.get('admin_two_factor_enabled', True) or require_otp:
        return _issue_email_otp(
            db=db,
            user=user,
            now=now,
            hash_field='admin_otp_hash',
            expires_field='admin_otp_expires',
            event_type='admin_otp_sent',
            subject='FlySmart Admin Portal — Verification Code (2FA)',
            portal_label='FlySmart Admin Portal',
        )

    return _complete_admin_login(db, user, now)


def admin_verify_otp():
    data = request.get_json(silent=True) or {}
    email = (data.get('email') or '').strip().lower()
    otp = (data.get('otp') or '').strip()

    if not validate_email(email) or len(otp) != 6 or not otp.isdigit():
        return jsonify({'error': 'Valid email and 6-digit verification code are required.'}), 400

    db = get_db()
    now = utc_now()
    user = db.users.find_one({'email': email})
    if not user or user.get('role') != 'admin':
        return jsonify({'error': 'Invalid verification request.'}), 401

    if user.get('is_active') is False:
        return jsonify({'error': 'Administrator account is suspended.'}), 403

    locked_resp = _check_admin_lockout(user, now)
    if locked_resp:
        return locked_resp

    ok, err_msg = _verify_otp_fields(user, otp, now, 'admin_otp_hash', 'admin_otp_expires')
    if not ok:
        if 'expired' in err_msg.lower():
            return jsonify({'error': err_msg}), 401
        return _record_admin_failure(db, user, 'admin_otp_failed', now, err_msg)

    return _complete_admin_login(db, user, now)


def update_admin_security():
    data = request.get_json(silent=True) or {}
    two_factor = bool(data.get('two_factor_enabled', False))
    db = get_db()
    now = utc_now()
    db.users.update_one(
        {'_id': ObjectId(g.current_user_id)},
        {'$set': {'admin_two_factor_enabled': two_factor, 'updated_at': now}},
    )
    updated = db.users.find_one({'_id': ObjectId(g.current_user_id)})
    log_user_activity(
        db=db,
        user=updated,
        action='update_admin_security',
        description=f"{'Enabled' if two_factor else 'Disabled'} Admin 2FA Email OTP protection",
        ip_address=get_client_ip(request),
        now=now,
    )
    updated = db.users.find_one({'_id': ObjectId(g.current_user_id)})
    return jsonify({
        'message': f"Admin 2FA Email OTP {'enabled' if two_factor else 'disabled'}.",
        'user': serialize_user(updated),
    }), 200
