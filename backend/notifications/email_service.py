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


def _build_html_body(message, subject='', cta_url=None, cta_label=None, include_dashboard_cta=True):
    app_url = 'https://flysmart-web.onrender.com/dashboard'
    if Config.CORS_ORIGINS:
        for origin in Config.CORS_ORIGINS:
            if origin.startswith('https://'):
                app_url = f"{origin.rstrip('/')}/dashboard"
                break
    airline_btn = (
        f'<a href="{cta_url}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 18px;border-radius:8px;margin-right:10px;margin-bottom:8px;">{cta_label or "Visit Airline Website"}</a>'
        if cta_url
        else ''
    )
    dashboard_btn = (
        f'<a href="{app_url}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 20px;border-radius:8px;">Open Price Alert Dashboard</a>'
        if include_dashboard_cta
        else ''
    )
    buttons_html = f'<div>{airline_btn}{dashboard_btn}</div>' if (airline_btn or dashboard_btn) else ''
    return f"""
        <div style="background:#f8fafc;padding:24px 12px;font-family:Inter,Segoe UI,Arial,sans-serif;">
          <div style="max-width:560px;margin:auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
            <div style="background:linear-gradient(135deg,#0f172a,#1d4ed8);padding:20px 24px;color:#ffffff;">
              <p style="margin:0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#93c5fd;font-weight:700;">FlySmart Fare Intelligence</p>
              <h2 style="margin:6px 0 0;font-size:20px;font-weight:700;color:#ffffff;">{subject or 'Flight Price Alert'}</h2>
            </div>
            <div style="padding:24px;">
              <div style="background:#eff6ff;border-left:4px solid #2563eb;border-radius:8px;padding:14px 16px;margin-bottom:20px;">
                <p style="margin:0;font-size:15px;color:#0f172a;line-height:1.6;font-weight:500;">{message}</p>
              </div>
              {buttons_html}
              <hr style="border:none;border-top:1px solid #e2e8f0;margin:22px 0 14px;" />
              <p style="margin:0;font-size:12px;color:#64748b;line-height:1.5;">You are receiving this automated security/account notification from FlySmart.</p>
            </div>
          </div>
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
    sender_name, _ = parseaddr(Config.SMTP_FROM)
    payload = {
        'to': to_email,
        'subject': subject,
        'name': sender_name or 'FlySmart Alerts',
        'message': message,
        'html': html_body,
    }
    if Config.EMAIL_WEBHOOK_SECRET:
        payload['secret'] = Config.EMAIL_WEBHOOK_SECRET
    resp = requests.post(Config.EMAIL_WEBHOOK_URL, json=payload, timeout=15)
    body_text = resp.text.strip() if isinstance(getattr(resp, 'text', None), str) else ''
    lower_body = body_text.lower()
    if resp.status_code >= 400 or lower_body.startswith('<!doctype') or lower_body.startswith('<html') or lower_body.startswith('error') or '"ok":false' in lower_body.replace(' ', ''):
        raise RuntimeError(f'Email webhook {resp.status_code}: {body_text[:250]}')
    return {'sent': True, 'status': 'delivered', 'channel': 'email'}


def send_email_notification(to_email, subject, message, cta_url=None, cta_label=None, include_dashboard_cta=True):
    if not to_email:
        return {'sent': False, 'status': 'skipped', 'channel': 'email'}

    plain_message = f"{message}\n\n{cta_label or 'Visit Airline Website'}: {cta_url}" if cta_url else message
    html_body = _build_html_body(
        message,
        subject=subject,
        cta_url=cta_url,
        cta_label=cta_label,
        include_dashboard_cta=include_dashboard_cta,
    )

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
            return sender_fn(to_email, subject, plain_message, html_body)
        except Exception as exc:
            logger.warning('%s send failed: %s', service_name, exc)
            log_api_error(get_db(), service_name, str(exc), {'to': to_email})
            return {'sent': False, 'status': 'failed', 'error': str(exc), 'channel': 'email'}

    if not Config.SMTP_USER or not Config.SMTP_PASSWORD:
        logger.info('[Email Mock] To=%s | Subject=%s | Body=%s', to_email, subject, plain_message)
        return {'sent': False, 'status': 'mock_logged', 'channel': 'email'}

    msg = MIMEMultipart('alternative')
    msg['Subject'] = subject
    msg['From'] = Config.SMTP_FROM
    msg['To'] = to_email

    text_part = MIMEText(plain_message, 'plain', 'utf-8')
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
