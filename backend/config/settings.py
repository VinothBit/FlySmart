import os
from pathlib import Path
from dotenv import load_dotenv

# Load .env from backend/ or project root if present
_BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(_BASE_DIR / '.env')
load_dotenv(_BASE_DIR.parent / '.env')


def _as_bool(value, default=False):
    if value is None:
        return default
    return str(value).strip().lower() in ('1', 'true', 'yes', 'on')


class Config:
    FLASK_ENV = os.getenv('FLASK_ENV', 'development')
    SECRET_KEY = os.getenv('SECRET_KEY', 'flysmart-dev-secret-change-in-production')
    JWT_SECRET_KEY = os.getenv('JWT_SECRET_KEY', 'flysmart-jwt-dev-secret-change-in-production')
    JWT_ACCESS_TOKEN_EXPIRES_HOURS = int(os.getenv('JWT_ACCESS_TOKEN_EXPIRES_HOURS', '24'))
    PORT = int(os.getenv('PORT', '5000'))
    CORS_ORIGINS = [
        o.strip()
        for o in os.getenv('CORS_ORIGINS', 'http://localhost:5173,http://localhost:3000').split(',')
        if o.strip()
    ]

    # Database
    MONGO_URI = os.getenv('MONGO_URI', '').strip()
    MONGO_DB_NAME = os.getenv('MONGO_DB_NAME', 'flysmart').strip() or 'flysmart'
    USE_MOCK_DB = _as_bool(os.getenv('USE_MOCK_DB'), default=not bool(os.getenv('MONGO_URI', '').strip()))

    # Real-Time Flight Fare APIs (SerpApi Google Flights priority, Duffel fallback)
    SERPAPI_API_KEY = os.getenv('SERPAPI_API_KEY', '').strip()
    DUFFEL_API_TOKEN = os.getenv('DUFFEL_API_TOKEN', '').strip()
    DUFFEL_API_BASE_URL = os.getenv('DUFFEL_API_BASE_URL', 'https://api.duffel.com').rstrip('/')
    FLIGHT_DATA_MODE = os.getenv('FLIGHT_DATA_MODE', 'auto').strip().lower()
    DISPLAY_CURRENCY = os.getenv('DISPLAY_CURRENCY', 'INR').strip().upper()

    # Razorpay Payment Gateway
    RAZORPAY_KEY_ID = os.getenv('RAZORPAY_KEY_ID', '').strip()
    RAZORPAY_KEY_SECRET = os.getenv('RAZORPAY_KEY_SECRET', '').strip()
    PAYMENT_MODE = os.getenv('PAYMENT_MODE', 'auto').strip().lower()

    # Price Tracker Scheduler
    ENABLE_PRICE_SCHEDULER = _as_bool(os.getenv('ENABLE_PRICE_SCHEDULER'), default=True)
    PRICE_CHECK_INTERVAL_MINUTES = int(os.getenv('PRICE_CHECK_INTERVAL_MINUTES', '15'))
    SIGNIFICANT_CHANGE_PERCENT = float(os.getenv('SIGNIFICANT_CHANGE_PERCENT', '5'))
    RATE_LIMIT_PER_MINUTE = int(os.getenv('RATE_LIMIT_PER_MINUTE', '120'))

    # Celery / Redis
    CELERY_BROKER_URL = os.getenv('CELERY_BROKER_URL', 'redis://localhost:6379/0')
    CELERY_RESULT_BACKEND = os.getenv('CELERY_RESULT_BACKEND', 'redis://localhost:6379/0')

    # Notifications
    TELEGRAM_BOT_TOKEN = os.getenv('TELEGRAM_BOT_TOKEN', '').strip()
    TELEGRAM_DEFAULT_CHAT_ID = os.getenv('TELEGRAM_DEFAULT_CHAT_ID', '').strip()

    SMTP_HOST = os.getenv('SMTP_HOST', 'smtp.gmail.com').strip()
    SMTP_PORT = int(os.getenv('SMTP_PORT', '587'))
    SMTP_USER = os.getenv('SMTP_USER', '').strip()
    SMTP_PASSWORD = os.getenv('SMTP_PASSWORD', '').strip()
    SMTP_FROM = os.getenv('SMTP_FROM', 'FlySmart Alerts <noreply@flysmart.example.com>').strip()
    SMTP_USE_TLS = _as_bool(os.getenv('SMTP_USE_TLS'), default=True)

    # HTTPS Email Providers (Port 443 - works on Render Free Tier where SMTP ports are blocked)
    BREVO_API_KEY = os.getenv('BREVO_API_KEY', '').strip()
    RESEND_API_KEY = os.getenv('RESEND_API_KEY', '').strip()
    EMAIL_WEBHOOK_URL = os.getenv('EMAIL_WEBHOOK_URL', '').strip()
    EMAIL_WEBHOOK_SECRET = os.getenv('EMAIL_WEBHOOK_SECRET', '').strip()

    # Google OAuth 2.0 (Google Identity Services)
    GOOGLE_CLIENT_ID = os.getenv('GOOGLE_CLIENT_ID', '').strip()
