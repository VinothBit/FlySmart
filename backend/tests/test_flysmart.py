from datetime import timedelta
from unittest.mock import MagicMock, patch
from bson import ObjectId

from config.database import get_db
from config.settings import Config
from models.schemas import utc_now
from notifications.email_service import send_email_notification
from notifications.telegram_service import send_telegram_message
from price_tracker.tracker_service import check_single_alert, run_price_check_cycle


def test_health_endpoint(client):
    res = client.get('/api/health')
    assert res.status_code == 200
    assert res.get_json()['status'] == 'ok'


def test_register_login_and_forgot_reset_password(client):
    reg = client.post(
        '/api/auth/register',
        json={
            'name': 'Priya Nair',
            'email': 'priya@example.com',
            'phone': '+919900112233',
            'password': 'StrongPassword99',
        },
    )
    assert reg.status_code == 201
    data = reg.get_json()
    assert 'token' in data
    assert data['user']['email'] == 'priya@example.com'

    # Duplicate email rejected
    dup = client.post(
        '/api/auth/register',
        json={'name': 'Dup', 'email': 'priya@example.com', 'password': 'StrongPassword99'},
    )
    assert dup.status_code == 409

    # Login succeeds
    login_res = client.post(
        '/api/auth/login',
        json={'email': 'priya@example.com', 'password': 'StrongPassword99'},
    )
    assert login_res.status_code == 200
    assert 'token' in login_res.get_json()

    # Forgot & Reset password flow
    forgot_res = client.post('/api/auth/forgot-password', json={'email': 'priya@example.com'})
    assert forgot_res.status_code == 200
    reset_token = forgot_res.get_json().get('dev_reset_token')
    assert reset_token

    reset_res = client.post(
        '/api/auth/reset-password',
        json={'token': reset_token, 'new_password': 'NewStrongPassword88'},
    )
    assert reset_res.status_code == 200

    relogin = client.post(
        '/api/auth/login',
        json={'email': 'priya@example.com', 'password': 'NewStrongPassword88'},
    )
    assert relogin.status_code == 200


def test_protected_endpoints_require_auth(client):
    assert client.get('/api/alerts').status_code == 401
    assert client.get('/api/bookings').status_code == 401
    assert client.get('/api/notifications').status_code == 401
    assert client.get('/api/admin/dashboard').status_code == 401


def test_admin_rbac_enforcement(client, auth_headers, admin_headers):
    assert client.get('/api/admin/dashboard', headers=auth_headers).status_code == 403
    ok_res = client.get('/api/admin/dashboard', headers=admin_headers)
    assert ok_res.status_code == 200
    assert 'stats' in ok_res.get_json()


def test_flight_search_details_and_revalidation(client):
    res = client.post(
        '/api/flights/search',
        json={
            'origin': 'MAA',
            'destination': 'DEL',
            'departure_date': '2027-01-15',
            'passengers': 1,
            'cabin_class': 'economy',
        },
    )
    assert res.status_code == 200
    body = res.get_json()
    assert body['count'] >= 1
    offer = body['offers'][0]
    offer_id = offer['provider_offer_id']

    details = client.get(f'/api/flights/details/{offer_id}')
    assert details.status_code == 200
    assert details.get_json()['offer']['provider_offer_id'] == offer_id

    reval = client.post('/api/flights/revalidate', json={'provider_offer_id': offer_id})
    assert reval.status_code == 200
    assert reval.get_json()['valid'] is True


def test_flight_search_validation_error(client):
    res = client.post(
        '/api/flights/search',
        json={'origin': 'MAA', 'destination': 'MAA', 'departure_date': '2027-01-15'},
    )
    assert res.status_code == 400


def test_price_alert_crud_and_ownership_isolation(client, auth_headers):
    create_res = client.post(
        '/api/alerts',
        headers=auth_headers,
        json={
            'origin': 'MAA',
            'destination': 'DEL',
            'departure_date': '2027-01-20',
            'target_price': 5000,
            'current_price': 6500,
            'currency': 'INR',
        },
    )
    assert create_res.status_code == 201
    alert_id = create_res.get_json()['alert']['id']

    # Another user cannot read or delete this alert
    other_reg = client.post(
        '/api/auth/register',
        json={'name': 'Other User', 'email': 'other@example.com', 'password': 'Password123!'},
    )
    other_headers = {'Authorization': f"Bearer {other_reg.get_json()['token']}"}
    assert client.get(f'/api/alerts/{alert_id}', headers=other_headers).status_code == 403
    assert client.delete(f'/api/alerts/{alert_id}', headers=other_headers).status_code == 403

    # Owner updates and views history
    upd = client.put(f'/api/alerts/{alert_id}', headers=auth_headers, json={'target_price': 4800})
    assert upd.status_code == 200
    assert upd.get_json()['alert']['target_price'] == 4800

    hist = client.get(f'/api/alerts/{alert_id}/history', headers=auth_headers)
    assert hist.status_code == 200
    assert len(hist.get_json()['history']) == 1

    del_res = client.delete(f'/api/alerts/{alert_id}', headers=auth_headers)
    assert del_res.status_code == 200


def test_price_drop_target_reached_and_duplicate_prevention(client, auth_headers):
    create_res = client.post(
        '/api/alerts',
        headers=auth_headers,
        json={
            'origin': 'MAA',
            'destination': 'DEL',
            'departure_date': '2027-02-01',
            'target_price': 5000,
            'current_price': 6500,
            'currency': 'INR',
        },
    )
    alert_id = create_res.get_json()['alert']['id']
    db = get_db()
    alert_doc = db.price_alerts.find_one({'_id': ObjectId(alert_id)})

    # 1. Significant price drop above target (6500 -> 5800 = -10.7%)
    res1 = check_single_alert(alert_doc, observed_price_override=5800, db=db)
    assert res1['notification_sent'] is True
    assert res1['notification_type'] == 'PRICE_DROP'
    assert 'dropped' in res1['notification_message'].lower()

    # 2. Target reached (5800 -> 4900 <= 5000)
    alert_doc = db.price_alerts.find_one({'_id': ObjectId(alert_id)})
    res2 = check_single_alert(alert_doc, observed_price_override=4900, db=db)
    assert res2['notification_sent'] is True
    assert res2['notification_type'] == 'TARGET_REACHED'
    assert '4,900' in res2['notification_message']

    # 3. Duplicate notification check when price stays at 4900
    alert_doc = db.price_alerts.find_one({'_id': ObjectId(alert_id)})
    res3 = check_single_alert(alert_doc, observed_price_override=4900, db=db)
    assert res3['notification_sent'] is False

    # 4. Price increase (4900 -> 5800)
    alert_doc = db.price_alerts.find_one({'_id': ObjectId(alert_id)})
    res4 = check_single_alert(alert_doc, observed_price_override=5800, db=db)
    assert res4['notification_sent'] is True
    assert res4['notification_type'] == 'PRICE_INCREASE'

    # 5. Scheduled cycle processes active alerts
    cycle = run_price_check_cycle(db=db)
    assert len(cycle) == 1
    assert cycle[0]['checked'] is True


def test_telegram_and_smtp_email_dispatch_with_mocks(monkeypatch):
    monkeypatch.setattr(Config, 'TELEGRAM_BOT_TOKEN', 'test-bot-token')
    monkeypatch.setattr(Config, 'SMTP_USER', 'alerts@flysmart.test')
    monkeypatch.setattr(Config, 'SMTP_PASSWORD', 'secret')

    mock_post_resp = MagicMock()
    mock_post_resp.status_code = 200
    with patch('notifications.telegram_service.requests.post', return_value=mock_post_resp) as mock_post:
        tg = send_telegram_message('123456', 'Chennai to Delhi dropped to ₹4,900')
        assert tg['sent'] is True
        assert tg['status'] == 'delivered'
        mock_post.assert_called_once()

    mock_smtp_instance = MagicMock()
    with patch('notifications.email_service.smtplib.SMTP') as mock_smtp:
        mock_smtp.return_value.__enter__.return_value = mock_smtp_instance
        em = send_email_notification('user@example.com', 'Price Drop', 'Fare dropped to ₹4,900')
        assert em['sent'] is True
        assert em['status'] == 'delivered'
        mock_smtp_instance.sendmail.assert_called_once()


def test_booking_workflow_and_api_error_handling(client, auth_headers):
    search_res = client.post(
        '/api/flights/search',
        json={'origin': 'BLR', 'destination': 'BOM', 'departure_date': '2027-02-10'},
    )
    offer = search_res.get_json()['offers'][0]

    # Attempting to book without verified payment is rejected
    unpaid = client.post(
        '/api/bookings/create',
        headers=auth_headers,
        json={
            'provider_offer_id': offer['provider_offer_id'],
            'passenger_details': [{'given_name': 'Ravi', 'family_name': 'Kumar'}],
        },
    )
    assert unpaid.status_code == 402

    # Create & verify mock Razorpay payment order
    pay_order = client.post(
        '/api/payments/create-order',
        headers=auth_headers,
        json={'amount': offer['price'], 'currency': 'INR', 'offer_id': offer['provider_offer_id']},
    )
    assert pay_order.status_code == 201
    order_id = pay_order.get_json()['order_id']

    verify_res = client.post(
        '/api/payments/verify',
        headers=auth_headers,
        json={
            'razorpay_order_id': order_id,
            'razorpay_payment_id': 'pay_mock_test_1',
            'razorpay_signature': 'mock_signature',
            'mode': 'mock',
        },
    )
    assert verify_res.status_code == 200
    assert verify_res.get_json()['verified'] is True

    # Create confirmed booking
    book_res = client.post(
        '/api/bookings/create',
        headers=auth_headers,
        json={
            'provider_offer_id': offer['provider_offer_id'],
            'passenger_details': [
                {
                    'title': 'mr',
                    'given_name': 'Ravi',
                    'family_name': 'Kumar',
                    'email': 'ravi@example.com',
                    'phone_number': '+919876543210',
                }
            ],
            'payment_id': 'pay_mock_test_1',
            'payment_order_id': order_id,
        },
    )
    assert book_res.status_code == 201
    booking = book_res.get_json()['booking']
    assert booking['booking_status'] == 'confirmed'
    assert booking['booking_reference'].startswith('FS')

    # Cancel booking
    cancel_res = client.post(
        '/api/bookings/cancel',
        headers=auth_headers,
        json={'booking_id': booking['id']},
    )
    assert cancel_res.status_code == 200
    assert cancel_res.get_json()['booking']['booking_status'] == 'cancelled'

    # Expired offer cannot be booked
    db = get_db()
    db.flights.update_one(
        {'provider_offer_id': offer['provider_offer_id']},
        {'$set': {'offer_expiry': (utc_now() - timedelta(minutes=10)).isoformat()}},
    )
    expired_reval = client.post(
        '/api/flights/revalidate',
        json={'provider_offer_id': offer['provider_offer_id']},
    )
    assert expired_reval.status_code == 200
    assert expired_reval.get_json()['valid'] is False


def test_duffel_api_error_logged_and_visible_to_admin(client, admin_headers, monkeypatch):
    monkeypatch.setattr(Config, 'DUFFEL_API_TOKEN', 'duffel_test_token')
    monkeypatch.setattr(Config, 'FLIGHT_DATA_MODE', 'auto')

    from integrations.duffel_client import duffel_client
    monkeypatch.setattr(duffel_client, 'token', 'duffel_test_token')

    fail_resp = MagicMock()
    fail_resp.status_code = 500
    fail_resp.text = 'Upstream provider outage'

    with patch('integrations.duffel_client.requests.post', return_value=fail_resp):
        res = client.post(
            '/api/flights/search',
            json={'origin': 'MAA', 'destination': 'DEL', 'departure_date': '2027-02-15'},
        )
        assert res.status_code == 502

    err_res = client.get('/api/admin/errors', headers=admin_headers)
    assert err_res.status_code == 200
    errors = err_res.get_json()['errors']
    assert len(errors) >= 1
    assert errors[0]['service'] == 'duffel_search'

