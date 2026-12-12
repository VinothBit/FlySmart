import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import parseaddr
import requests
from config.database import get_db
from config.settings import Config
from models.schemas import log_api_error

logger = logging.getLogger(__name__)


def _build_html_body(message):
    return f"""
        <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="color:#1d4ed8;margin-top:0;">FlySmart Fare Alert</h2>
          <p style="font-size:15px;color:#0f172a;line-height:1.6;">{message}</p>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
          <p style="font-size:12px;color:#64748b;">Manage your alert preferences anytime inside your FlySmart Dashboard.</p>
        </div>
        """


def _send_via_brevo(to_email, subject, message, html_body):
    sender_name, sender_email = parseaddr(Config.SMTP_FROM)
    sender_email = sender_email or Config.SMTP_USER
    if not sender_email:
        raise ValueError('BREVO_API_KEY requires SMTP_FROM or SMTP_USER sender email.')
    resp = requests.post(
        'https://api.brevo.com/v3/smtp/email',
        headers={
            'api-key': Config.BREVO_API_KEY,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        },
        json={
            'sender': {'name': sender_name or 'FlySmart Alerts', 'email': sender_email},
            'to': [{'email': to_email}],
            'subject': subject,
            'textContent': message,
            'htmlContent': html_body,
        },
        timeout=15,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f'Brevo API {resp.status_code}: {resp.text[:250]}')
    return {'sent': True, 'status': 'delivered', 'channel': 'email'}


def _send_via_resend(to_email, subject, message, html_body):
    sender = Config.SMTP_FROM or 'FlySmart Alerts <onboarding@resend.dev>'
    if 'example.com' in sender:
        sender = 'FlySmart Alerts <onboarding@resend.dev>'
    resp = requests.post(
        'https://api.resend.com/emails',
        headers={
            'Authorization': f'Bearer {Config.RESEND_API_KEY}',
            'Content-Type': 'application/json',
        },
        json={
            'from': sender,
            'to': [to_email],
            'subject': subject,
            'text': message,
            'html': html_body,
        },
        timeout=15,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f'Resend API {resp.status_code}: {resp.text[:250]}')
    return {'sent': True, 'status': 'delivered', 'channel': 'email'}


def _send_via_webhook(to_email, subject, message, html_body):
    payload = {
        'to': to_email,
        'subject': subject,
        'message': message,
        'html': html_body,
    }
    if Config.EMAIL_WEBHOOK_SECRET:
        payload['secret'] = Config.EMAIL_WEBHOOK_SECRET
    resp = requests.post(Config.EMAIL_WEBHOOK_URL, json=payload, timeout=15)
    if resp.status_code >= 400:
        raise RuntimeError(f'Email webhook {resp.status_code}: {resp.text[:250]}')
    return {'sent': True, 'status': 'delivered', 'channel': 'email'}


def send_email_notification(to_email, subject, message):
    if not to_email:
        return {'sent': False, 'status': 'skipped', 'channel': 'email'}

    html_body = _build_html_body(message)

    # Prefer HTTPS Port 443 email providers when configured (Render free tier blocks SMTP ports 25/465/587)
    https_providers = [
        ('brevo_email', bool(Config.BREVO_API_KEY), _send_via_brevo),
        ('resend_email', bool(Config.RESEND_API_KEY), _send_via_resend),
        ('webhook_email', bool(Config.EMAIL_WEBHOOK_URL), _send_via_webhook),
    ]
    for service_name, enabled, sender_fn in https_providers:
        if not enabled:
            continue
        try:
            return sender_fn(to_email, subject, message, html_body)
        except Exception as exc:
            logger.warning('%s send failed: %s', service_name, exc)
            log_api_error(get_db(), service_name, str(exc), {'to': to_email})
            return {'sent': False, 'status': 'failed', 'error': str(exc), 'channel': 'email'}

    if not Config.SMTP_USER or not Config.SMTP_PASSWORD:
        logger.info('[Email Mock] To=%s | Subject=%s | Body=%s', to_email, subject, message)
        return {'sent': False, 'status': 'mock_logged', 'channel': 'email'}

    msg = MIMEMultipart('alternative')
    msg['Subject'] = subject
    msg['From'] = Config.SMTP_FROM
    msg['To'] = to_email

    text_part = MIMEText(message, 'plain', 'utf-8')
    html_part = MIMEText(html_body, 'html', 'utf-8')
    msg.attach(text_part)
    msg.attach(html_part)

    try:
        with smtplib.SMTP(Config.SMTP_HOST, Config.SMTP_PORT, timeout=15) as server:
            if Config.SMTP_USE_TLS:
                server.starttls()
            server.login(Config.SMTP_USER, Config.SMTP_PASSWORD)
            server.sendmail(Config.SMTP_FROM, [to_email], msg.as_string())
        return {'sent': True, 'status': 'delivered', 'channel': 'email'}
    except Exception as exc:
        logger.warning('SMTP send failed: %s', exc)
        log_api_error(get_db(), 'smtp_email', str(exc), {'to': to_email})
        return {'sent': False, 'status': 'failed', 'error': str(exc), 'channel': 'email'}
