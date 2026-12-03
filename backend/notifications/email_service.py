import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from config.database import get_db
from config.settings import Config
from models.schemas import log_api_error

logger = logging.getLogger(__name__)


def send_email_notification(to_email, subject, message):
    if not to_email:
        return {'sent': False, 'status': 'skipped', 'channel': 'email'}

    if not Config.SMTP_USER or not Config.SMTP_PASSWORD:
        logger.info('[Email Mock] To=%s | Subject=%s | Body=%s', to_email, subject, message)
        return {'sent': False, 'status': 'mock_logged', 'channel': 'email'}

    msg = MIMEMultipart('alternative')
    msg['Subject'] = subject
    msg['From'] = Config.SMTP_FROM
    msg['To'] = to_email

    text_part = MIMEText(message, 'plain', 'utf-8')
    html_part = MIMEText(
        f"""
        <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="color:#1d4ed8;margin-top:0;">FlySmart Fare Alert</h2>
          <p style="font-size:15px;color:#0f172a;line-height:1.6;">{message}</p>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
          <p style="font-size:12px;color:#64748b;">Manage your alert preferences anytime inside your FlySmart Dashboard.</p>
        </div>
        """,
        'html',
        'utf-8',
    )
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
