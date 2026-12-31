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
    assert client.get('/api/auth/me').status_code == 401
    assert client.get('/api/notifications').status_code == 401
    assert client.get('/api/admin/dashboard').status_code == 401


def test_admin_rbac_enforcement(client, auth_headers, admin_headers):
    assert client.get('/api/admin/dashboard', headers=auth_headers).status_code == 403
    ok_res = client.get('/api/admin/dashboard', headers=admin_headers)
    assert ok_res.status_code == 200
    assert 'stats' in ok_res.get_json()


def test_create_alert_auto_fetches_fare_and_rejects_same_route(client, auth_headers):
    bad = client.post(
        '/api/alerts',
        headers=auth_headers,
        json={'origin': 'MAA', 'destination': 'MAA', 'departure_date': '2027-01-15', 'target_price': 5000},
    )
    assert bad.status_code == 400

    res = client.post(
        '/api/alerts',
        headers=auth_headers,
        json={
            'origin': 'MAA',
            'destination': 'DEL',
            'departure_date': '2027-01-15',
            'target_price': 5000,
        },
    )
    assert res.status_code == 201
    alert = res.get_json()['alert']
    assert alert['current_price'] is not None
    assert alert['current_price'] > 0
    assert alert['airline']
    assert alert['flight_number']
    assert not (alert.get('airline_url') or '').startswith('https://www.google.com')
    assert len(alert['available_flights']) >= 1
    assert alert['offers_count'] >= len(alert['available_flights'])

    from integrations.airline_links import get_airline_url
    assert get_airline_url('IndiGo', '6E 6797') == 'https://www.goindigo.in/'
    assert get_airline_url('Air India', 'AI 2504') == 'https://www.airindia.com/'
    assert get_airline_url('Akasa Air', 'QP 1345') == 'https://www.akasaair.com/'

    hist = client.get(f"/api/alerts/{alert['id']}/history", headers=auth_headers)
    assert hist.status_code == 200
    assert len(hist.get_json()['history']) == 1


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


def test_notifications_read_status(client, auth_headers):
    # Create alert and trigger an immediate price check that hits target
    alert_res = client.post(
        '/api/alerts',
        headers=auth_headers,
        json={
            'origin': 'BLR',
            'destination': 'BOM',
            'departure_date': '2027-02-10',
            'target_price': 6000,
            'current_price': 6500,
            'currency': 'INR',
        },
    )
    assert alert_res.status_code == 201
    alert_id = alert_res.get_json()['alert']['id']

    check_res = client.post(
        f'/api/alerts/{alert_id}/check',
        headers=auth_headers,
        json={'observed_price': 5500},
    )
    assert check_res.status_code == 200
    assert check_res.get_json()['notification_sent'] is True

    # Verify notifications can be listed and marked as read
    notif_res = client.get('/api/notifications', headers=auth_headers)
    assert notif_res.status_code == 200
    notifications = notif_res.get_json()['notifications']
    assert len(notifications) >= 1
    assert notifications[0]['read_status'] is False

    mark_res = client.put(
        f"/api/notifications/{notifications[0]['id']}/read",
        headers=auth_headers,
    )
    assert mark_res.status_code == 200
    assert mark_res.get_json()['notification']['read_status'] is True

    mark_all_res = client.put('/api/notifications/read-all', headers=auth_headers)
    assert mark_all_res.status_code == 200


def test_duffel_api_error_logged_and_visible_to_admin(client, auth_headers, admin_headers, monkeypatch):
    create_res = client.post(
        '/api/alerts',
        headers=auth_headers,
        json={
            'origin': 'MAA',
            'destination': 'DEL',
            'departure_date': '2027-02-15',
            'target_price': 5000,
            'current_price': 6500,
        },
    )
    alert_id = create_res.get_json()['alert']['id']

    monkeypatch.setattr(Config, 'DUFFEL_API_TOKEN', 'duffel_test_token')
    monkeypatch.setattr(Config, 'FLIGHT_DATA_MODE', 'duffel')

    from integrations.duffel_client import duffel_client
    monkeypatch.setattr(duffel_client, 'token', 'duffel_test_token')

    fail_resp = MagicMock()
    fail_resp.status_code = 500
    fail_resp.text = 'Upstream provider outage'

    with patch('integrations.duffel_client.requests.post', return_value=fail_resp):
        check_res = client.post(f'/api/alerts/{alert_id}/check', headers=auth_headers)
        assert check_res.status_code == 200
        assert check_res.get_json()['checked'] is False

    err_res = client.get('/api/admin/errors', headers=admin_headers)
    assert err_res.status_code == 200
    errors = err_res.get_json()['errors']
    assert len(errors) >= 1
    assert errors[0]['service'] in ('duffel_search', 'price_tracker')


def test_serpapi_google_flights_realtime_parsing(monkeypatch):
    from integrations.serpapi_flights_client import serpapi_client, _ROUTE_CACHE

    _ROUTE_CACHE.clear()
    monkeypatch.setattr(Config, 'SERPAPI_API_KEY', 'test_serp_key')
    monkeypatch.setattr(Config, 'FLIGHT_DATA_MODE', 'auto')
    monkeypatch.setattr(Config, 'DISPLAY_CURRENCY', 'INR')

    fake_serp_json = {
        'best_flights': [
            {
                'price': 4899,
                'total_duration': 165,
                'flights': [
                    {
                        'airline': 'IndiGo',
                        'flight_number': '6E 2041',
                        'departure_airport': {'id': 'MAA', 'time': '2026-12-26 06:15'},
                        'arrival_airport': {'id': 'DEL', 'time': '2026-12-26 09:00'},
                        'duration': 165,
                    }
                ],
            }
        ],
        'other_flights': [
            {
                'price': 6120,
                'total_duration': 170,
                'flights': [
                    {
                        'airline': 'Air India',
                        'flight_number': 'AI 539',
                        'departure_airport': {'id': 'MAA', 'time': '2026-12-26 11:00'},
                        'arrival_airport': {'id': 'DEL', 'time': '2026-12-26 13:50'},
                        'duration': 170,
                    }
                ],
            }
        ],
    }

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = fake_serp_json

    with patch('integrations.serpapi_flights_client.requests.get', return_value=mock_resp) as mock_get:
        result = serpapi_client.search_offers('MAA', 'DEL', '2026-12-26', use_cache=False)
        mock_get.assert_called_once()
        assert result['mode'] == 'google_flights'
        assert len(result['offers']) == 2
        cheapest = result['offers'][0]
        assert cheapest['airline'] == 'IndiGo'
        assert cheapest['flight_number'] == '6E 2041'
        assert cheapest['price'] == 4899.0
        assert cheapest['currency'] == 'INR'
        assert cheapest['is_mock'] is False


def test_google_flights_direct_parsing(monkeypatch):
    import json
    from integrations.google_flights_direct import google_flights_direct_client, _DIRECT_CACHE

    _DIRECT_CACHE.clear()
    monkeypatch.setattr(Config, 'DISPLAY_CURRENCY', 'INR')

    fake_payload = [
        None,
        None,
        [
            [
                [
                    [
                        'one-way',
                        ['IndiGo'],
                        [
                            [
                                None, None, None, 'MAA', 'Chennai', 'New Delhi', 'DEL', None,
                                [9, 30], None, [12, 25], 175, None, None, None, None, None, None,
                                None, None, [2026, 12, 26], [2026, 12, 26], ['6E', '2202', None, 'IndiGo'],
                            ]
                        ],
                    ],
                    [[None, 11085]],
                ]
            ],
            [],
        ],
        [
            [
                [
                    [
                        'one-way',
                        ['Air India'],
                        [
                            [
                                None, None, None, 'MAA', 'Chennai', 'New Delhi', 'DEL', None,
                                [22, 15], None, [1, 10], 175, None, None, None, None, None, None,
                                None, None, [2026, 12, 26], [2026, 12, 27], ['AI', '2504', None, 'Air India'],
                            ]
                        ],
                    ],
                    [[None, 11775]],
                ]
            ],
            [],
        ],
    ]
    fake_html = f'<html><script class="ds:1">AF_initDataCallback({{key: "ds:1", data:{json.dumps(fake_payload)}, sideChannel: {{}}}});</script></html>'

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.text = fake_html

    with patch('integrations.google_flights_direct.requests.get', return_value=mock_resp) as mock_get:
        res = google_flights_direct_client.search_offers('MAA', 'DEL', '2026-12-26', use_cache=False)
        mock_get.assert_called_once()
        assert res['mode'] == 'google_flights'
        assert len(res['offers']) == 2
        cheapest = res['offers'][0]
        assert cheapest['airline'] == 'IndiGo'
        assert cheapest['flight_number'] == '6E 2202'
        assert cheapest['price'] == 11085.0
        offer = res['offers'][1]
        assert offer['airline'] == 'Air India'
        assert offer['flight_number'] == 'AI 2504'
        assert offer['price'] == 11775.0
        assert offer['currency'] == 'INR'
        assert offer['departure_time'] == '2026-12-26T22:15:00'
        assert offer['is_mock'] is False


def test_immediate_notification_when_created_or_updated_below_target(client, auth_headers):
    # 1. Creating an alert whose current_price <= target_price immediately notifies
    create_res = client.post(
        '/api/alerts',
        headers=auth_headers,
        json={
            'origin': 'MAA',
            'destination': 'DEL',
            'departure_date': '2026-12-26',
            'target_price': 12500,
            'current_price': 11775,
            'currency': 'INR',
        },
    )
    assert create_res.status_code == 201
    payload = create_res.get_json()
    assert payload['notification_sent'] is True
    assert '11,775' in payload['notification_message']
    assert payload['alert']['last_notified_type'] == 'TARGET_REACHED'

    notifs = client.get('/api/notifications', headers=auth_headers).get_json()['notifications']
    assert any(n['alert_id'] == payload['alert']['id'] and n['notification_type'] == 'TARGET_REACHED' for n in notifs)

    # 2. Updating target_price above current_price on an unnotified alert also triggers immediately
    create_above = client.post(
        '/api/alerts',
        headers=auth_headers,
        json={
            'origin': 'DEL',
            'destination': 'BOM',
            'departure_date': '2026-12-26',
            'target_price': 5000,
            'current_price': 7339,
            'currency': 'INR',
        },
    )
    assert create_above.status_code == 201
    assert create_above.get_json()['notification_sent'] is False
    alert_id2 = create_above.get_json()['alert']['id']

    upd_res = client.put(
        f'/api/alerts/{alert_id2}',
        headers=auth_headers,
        json={'target_price': 8000},
    )
    assert upd_res.status_code == 200
    upd_payload = upd_res.get_json()
    assert upd_payload['notification_sent'] is True
    assert upd_payload['alert']['last_notified_type'] == 'TARGET_REACHED'


def test_https_email_providers_for_cloud_deploy(monkeypatch):
    monkeypatch.setattr(Config, 'SMTP_FROM', 'FlySmart Alerts <alerts@flysmart.test>')
    monkeypatch.setattr(Config, 'BREVO_API_KEY', '')
    monkeypatch.setattr(Config, 'RESEND_API_KEY', '')
    monkeypatch.setattr(Config, 'EMAIL_WEBHOOK_URL', '')

    ok_resp = MagicMock()
    ok_resp.status_code = 200

    # 1. Brevo HTTPS API
    monkeypatch.setattr(Config, 'BREVO_API_KEY', 'brevo-key')
    with patch('notifications.email_service.requests.post', return_value=ok_resp) as mock_post:
        res = send_email_notification('traveler@example.com', 'Target Reached', 'Fare is ₹11,775')
        assert res['sent'] is True
        assert res['status'] == 'delivered'
        assert mock_post.call_args.args[0] == 'https://api.brevo.com/v3/smtp/email'

    # 2. Email Webhook (e.g. Google Apps Script Gmail Relay)
    monkeypatch.setattr(Config, 'BREVO_API_KEY', '')
    monkeypatch.setattr(Config, 'EMAIL_WEBHOOK_URL', 'https://script.google.com/macros/s/test/exec')
    with patch('notifications.email_service.requests.post', return_value=ok_resp) as mock_post:
        res = send_email_notification('traveler@example.com', 'Target Reached', 'Fare is ₹11,775')
        assert res['sent'] is True
        assert res['status'] == 'delivered'
        assert mock_post.call_args.args[0] == 'https://script.google.com/macros/s/test/exec'


def test_admin_login_logout_tracking_and_audit_logs(client, admin_headers):
    reg = client.post(
        '/api/auth/register',
        json={'name': 'Session User', 'email': 'session@example.com', 'password': 'StrongPassword99'},
    )
    assert reg.status_code == 201
    user_token = reg.get_json()['token']
    user_hdr = {'Authorization': f'Bearer {user_token}'}

    dash_online = client.get('/api/admin/dashboard', headers=admin_headers).get_json()['stats']
    assert dash_online['online_users'] >= 2
    assert dash_online['total_logins'] >= 2

    out_res = client.post('/api/auth/logout', headers=user_hdr)
    assert out_res.status_code == 200

    dash_after = client.get('/api/admin/dashboard', headers=admin_headers).get_json()['stats']
    assert dash_after['total_logouts'] >= 1

    users = client.get('/api/admin/users', headers=admin_headers).get_json()['users']
    session_user = next(u for u in users if u['email'] == 'session@example.com')
    assert session_user['is_online'] is False
    assert session_user['login_count'] == 1
    assert session_user['last_login_at'] is not None
    assert session_user['last_logout_at'] is not None

    logs = client.get('/api/admin/auth-logs', headers=admin_headers).get_json()['logs']
    user_events = [l['event'] for l in logs if l['email'] == 'session@example.com']
    assert 'logout' in user_events
    assert 'register' in user_events

    # User creates & updates an alert and checks admin activity feed
    al_res = client.post(
        '/api/alerts',
        headers=user_hdr,
        json={'origin': 'MAA', 'destination': 'DEL', 'departure_date': '2026-12-26', 'target_price': 9000, 'current_price': 11000},
    )
    assert al_res.status_code == 201
    act_res = client.get(f"/api/admin/activity?user_id={session_user['id']}", headers=admin_headers)
    assert act_res.status_code == 200
    actions = [a['action'] for a in act_res.get_json()['activities']]
    assert 'create_alert' in actions
    assert 'logout' in actions

    users_after = client.get('/api/admin/users', headers=admin_headers).get_json()['users']
    updated_session_user = next(u for u in users_after if u['email'] == 'session@example.com')
    assert updated_session_user['alerts_count'] == 1
    assert 'Created alert MAA' in updated_session_user['last_action']


def test_forgot_password_sends_reset_email_in_production(client, monkeypatch):
    reg = client.post(
        '/api/auth/register',
        json={'name': 'Reset User', 'email': 'resetme@example.com', 'password': 'OldPassword123'},
    )
    assert reg.status_code == 201

    monkeypatch.setattr(Config, 'FLASK_ENV', 'production')
    monkeypatch.setattr(Config, 'CORS_ORIGINS', ['https://flysmart-web.onrender.com'])
    monkeypatch.setattr(Config, 'EMAIL_WEBHOOK_URL', 'https://script.google.com/macros/s/test/exec')

    ok_resp = MagicMock()
    ok_resp.status_code = 200
    with patch('notifications.email_service.requests.post', return_value=ok_resp) as mock_post:
        res = client.post('/api/auth/forgot-password', json={'email': 'resetme@example.com'})
        assert res.status_code == 200
        data = res.get_json()
        assert 'dev_reset_token' not in data
        mock_post.assert_called_once()
        sent_payload = mock_post.call_args.kwargs['json']
        assert sent_payload['to'] == 'resetme@example.com'
        assert 'https://flysmart-web.onrender.com/reset-password?token=' in sent_payload['html']


def test_google_oauth_sign_in_and_config(client, monkeypatch):
    # Disabled when GOOGLE_CLIENT_ID is missing
    cfg0 = client.get('/api/auth/google-config').get_json()
    assert cfg0['enabled'] is False
    unconf = client.post('/api/auth/google', json={'credential': 'fake-jwt'})
    assert unconf.status_code == 503

    monkeypatch.setattr(Config, 'GOOGLE_CLIENT_ID', '12345-test.apps.googleusercontent.com')
    cfg1 = client.get('/api/auth/google-config').get_json()
    assert cfg1['enabled'] is True
    assert cfg1['client_id'] == '12345-test.apps.googleusercontent.com'

    # Reject wrong audience
    bad_aud = MagicMock()
    bad_aud.status_code = 200
    bad_aud.json.return_value = {
        'aud': 'other-app.apps.googleusercontent.com',
        'iss': 'https://accounts.google.com',
        'email': 'googleuser@example.com',
        'email_verified': 'true',
    }
    with patch('controllers.auth_controller.requests.get', return_value=bad_aud):
        r_bad = client.post('/api/auth/google', json={'credential': 'token-bad-aud'})
        assert r_bad.status_code == 401

    # Valid Google token registers new user and issues FlySmart JWT
    ok_google = MagicMock()
    ok_google.status_code = 200
    ok_google.json.return_value = {
        'aud': '12345-test.apps.googleusercontent.com',
        'iss': 'https://accounts.google.com',
        'sub': 'google-sub-999',
        'email': 'googleuser@example.com',
        'email_verified': 'true',
        'name': 'Google Traveler',
        'picture': 'https://lh3.googleusercontent.com/a/test',
    }
    with patch('controllers.auth_controller.requests.get', return_value=ok_google):
        r1 = client.post('/api/auth/google', json={'credential': 'valid-google-id-token'})
        assert r1.status_code == 201
        d1 = r1.get_json()
        assert d1['token']
        assert d1['user']['email'] == 'googleuser@example.com'
        assert d1['user']['auth_provider'] == 'google'

        # Subsequent Google sign-in logs into existing account
        r2 = client.post('/api/auth/google', json={'credential': 'valid-google-id-token'})
        assert r2.status_code == 200
        d2 = r2.get_json()
        assert d2['user']['id'] == d1['user']['id']
        assert d2['user']['login_count'] == 2


def test_serialize_doc_marks_utc_timestamps_with_z():
    from datetime import datetime, timezone
    from models.schemas import serialize_doc, utc_iso

    naive_utc = datetime(2026, 12, 14, 12, 29, 10)
    aware_utc = datetime(2026, 12, 14, 12, 29, 10, tzinfo=timezone.utc)

    serialized = serialize_doc({'created_at': naive_utc, 'updated_at': aware_utc})
    assert serialized['created_at'] == '2026-12-14T12:29:10Z'
    assert serialized['updated_at'] == '2026-12-14T12:29:10Z'
    assert utc_iso(naive_utc) == '2026-12-14T12:29:10Z'


def test_advanced_admin_login_role_gate_2fa_and_lockout(client, auth_headers, admin_headers):
    db = get_db()

    # Non-admin traveler is rejected with 403 and logged as admin_login_denied
    denied = client.post(
        '/api/auth/admin/login',
        json={'email': 'traveler@example.com', 'password': 'Password123!'},
    )
    assert denied.status_code == 403
    assert db.auth_logs.find_one({'email': 'traveler@example.com', 'event': 'admin_login_denied'}) is not None

    # Enable mandatory 2FA OTP via authenticated admin security endpoint
    sec = client.put('/api/auth/admin/security', headers=admin_headers, json={'two_factor_enabled': True})
    assert sec.status_code == 200
    assert sec.get_json()['user']['admin_two_factor_enabled'] is True

    # Admin automatically triggers 2FA OTP on standard /api/auth/login with no extra flag
    auto_norm = client.post(
        '/api/auth/login',
        json={'email': 'admin@example.com', 'password': 'AdminPass123!'},
    )
    assert auto_norm.status_code == 200
    assert auto_norm.get_json()['requires_otp'] is True
    assert auto_norm.get_json()['otp_expires_minutes'] == 2

    # Step 1 admin portal login triggers OTP challenge automatically without exposing hash
    step1 = client.post(
        '/api/auth/admin/login',
        json={'email': 'admin@example.com', 'password': 'AdminPass123!'},
    )
    assert step1.status_code == 200
    s1_data = step1.get_json()
    assert s1_data['requires_otp'] is True
    assert s1_data['otp_expires_minutes'] == 2
    assert s1_data['dev_otp']

    # Normal traveler logs straight in via /api/auth/login (no OTP required by default)
    traveler_ok = client.post(
        '/api/auth/login',
        json={'email': 'traveler@example.com', 'password': 'Password123!'},
    )
    assert traveler_ok.status_code == 200
    assert 'token' in traveler_ok.get_json()

    # Optional 2FA OTP verification via /api/auth/verify-otp works when requested
    norm1 = client.post(
        '/api/auth/login',
        json={'email': 'traveler@example.com', 'password': 'Password123!', 'require_otp': True},
    )
    assert norm1.status_code == 200
    n1_data = norm1.get_json()
    assert n1_data['requires_otp'] is True
    assert n1_data['otp_expires_minutes'] == 2
    assert n1_data['dev_otp']

    norm2 = client.post(
        '/api/auth/verify-otp',
        json={'email': 'traveler@example.com', 'otp': n1_data['dev_otp']},
    )
    assert norm2.status_code == 200
    assert norm2.get_json()['token']
    assert 'login_otp_hash' not in norm2.get_json()['user']

    # Step 2 verify OTP completes login and returns JWT + security_summary
    step2 = client.post(
        '/api/auth/admin/verify-otp',
        json={'email': 'admin@example.com', 'otp': s1_data['dev_otp']},
    )
    assert step2.status_code == 200
    s2_data = step2.get_json()
    assert s2_data['token']
    assert 'admin_otp_hash' not in s2_data['user']
    assert s2_data['security_summary']['two_factor_enabled'] is True

    # Brute-force lockout after 5 wrong admin password attempts
    for i in range(4):
        bad = client.post(
            '/api/auth/admin/login',
            json={'email': 'admin@example.com', 'password': 'WrongPassword!'},
        )
        assert bad.status_code == 401
        assert bad.get_json()['attempts_remaining'] == 4 - i

    locked = client.post(
        '/api/auth/admin/login',
        json={'email': 'admin@example.com', 'password': 'WrongPassword!'},
    )
    assert locked.status_code == 423
    assert locked.get_json()['attempts_remaining'] == 0

    # Even the right password is blocked while locked
    blocked_even_valid = client.post(
        '/api/auth/admin/login',
        json={'email': 'admin@example.com', 'password': 'AdminPass123!'},
    )
    assert blocked_even_valid.status_code == 423


def test_webhook_rejects_html_error_body_and_production_otp_checks_delivery(client, admin_headers, monkeypatch):
    monkeypatch.setattr(Config, 'FLASK_ENV', 'production')
    monkeypatch.setattr(Config, 'EMAIL_WEBHOOK_URL', 'https://script.google.com/macros/s/test/exec')

    html_err = MagicMock()
    html_err.status_code = 200
    html_err.text = '<!doctype html><html><body>Script error</body></html>'
    with patch('notifications.email_service.requests.post', return_value=html_err):
        failed = send_email_notification('admin@example.com', 'OTP Code', 'Code: 123456', include_dashboard_cta=False)
        assert failed['sent'] is False
        assert failed['status'] == 'failed'

        otp_fail = client.post(
            '/api/auth/login',
            json={'email': 'admin@example.com', 'password': 'AdminPass123!'},
        )
        assert otp_fail.status_code == 503


def test_create_alert_exposes_price_fetch_error_when_provider_fails(client, auth_headers):
    with patch('controllers.alert_controller.fetch_flight_offers', side_effect=RuntimeError('Google Flights response missing ds:1 fare payload')):
        res = client.post(
            '/api/alerts',
            headers=auth_headers,
            json={
                'origin': 'HYD',
                'destination': 'DEL',
                'departure_date': '2027-01-15',
                'target_price': 9000,
            },
        )
        assert res.status_code == 201
        data = res.get_json()
        assert data['alert']['current_price'] is None
        assert 'missing ds:1' in data['price_fetch_error']




