import os
import sys
from pathlib import Path
import mongomock
import pytest

# Ensure tests always run isolated in-memory and never touch live Atlas/APIs at import time
os.environ['USE_MOCK_DB'] = 'true'
os.environ['ENABLE_PRICE_SCHEDULER'] = 'false'
os.environ['FLIGHT_DATA_MODE'] = 'mock'

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import create_app
from config.database import set_db
from config.settings import Config
from middleware.rate_limiter import reset_rate_limits


@pytest.fixture(autouse=True)
def _isolate_notification_config(monkeypatch):
    monkeypatch.setattr(Config, 'BREVO_API_KEY', '')
    monkeypatch.setattr(Config, 'RESEND_API_KEY', '')
    monkeypatch.setattr(Config, 'EMAIL_WEBHOOK_URL', '')
    monkeypatch.setattr(Config, 'EMAIL_WEBHOOK_SECRET', '')
    monkeypatch.setattr(Config, 'SMTP_USER', '')
    monkeypatch.setattr(Config, 'SMTP_PASSWORD', '')
    monkeypatch.setattr(Config, 'TELEGRAM_BOT_TOKEN', '')
    monkeypatch.setattr(Config, 'GOOGLE_CLIENT_ID', '')


@pytest.fixture()
def app():
    reset_rate_limits()
    mock_client = mongomock.MongoClient()
    test_db = mock_client['flysmart_test']
    application = create_app({'TESTING': True})
    set_db(test_db)
    yield application


@pytest.fixture()
def client(app):
    return app.test_client()


@pytest.fixture()
def auth_headers(client):
    res = client.post(
        '/api/auth/register',
        json={
            'name': 'Test Traveler',
            'email': 'traveler@example.com',
            'phone': '+919876543210',
            'password': 'Password123!',
        },
    )
    assert res.status_code == 201
    token = res.get_json()['token']
    return {'Authorization': f'Bearer {token}'}


@pytest.fixture()
def admin_headers(client):
    from config.database import get_db
    from models.schemas import default_notification_preferences, utc_now
    from services.password_service import hash_password

    db = get_db()
    pw_hash = hash_password('AdminPass123!')
    inserted = db.users.insert_one({
        'name': 'Admin User',
        'email': 'admin@example.com',
        'password_hash': pw_hash,
        'phone': '',
        'role': 'admin',
        'is_active': True,
        'notification_preferences': default_notification_preferences(),
        'created_at': utc_now(),
    })
    db.users.update_one({'_id': inserted.inserted_id}, {'$set': {'user_id': str(inserted.inserted_id)}})

    res = client.post(
        '/api/auth/login',
        json={'email': 'admin@example.com', 'password': 'AdminPass123!'},
    )
    assert res.status_code == 200
    data = res.get_json()
    if data.get('requires_otp'):
        res = client.post(
            '/api/auth/verify-otp',
            json={'email': 'admin@example.com', 'otp': data['dev_otp']},
        )
        assert res.status_code == 200
        data = res.get_json()
    token = data['token']
    return {'Authorization': f'Bearer {token}'}
