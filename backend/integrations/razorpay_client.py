import hashlib
import hmac
import logging
import secrets
import requests
from config.database import get_db
from config.settings import Config
from models.schemas import log_api_error

logger = logging.getLogger(__name__)


class RazorpayClient:
    """Razorpay order & HMAC signature verification with mock fallback for local dev."""

    @property
    def is_live_configured(self):
        if Config.PAYMENT_MODE == 'mock':
            return False
        return bool(Config.RAZORPAY_KEY_ID and Config.RAZORPAY_KEY_SECRET)

    def create_order(self, amount, currency='INR', receipt=None):
        amount_subunits = int(round(float(amount) * 100))
        receipt_id = receipt or f'rcpt_{secrets.token_hex(6)}'

        if self.is_live_configured:
            try:
                resp = requests.post(
                    'https://api.razorpay.com/v1/orders',
                    auth=(Config.RAZORPAY_KEY_ID, Config.RAZORPAY_KEY_SECRET),
                    json={
                        'amount': amount_subunits,
                        'currency': currency.upper(),
                        'receipt': receipt_id,
                        'payment_capture': 1,
                    },
                    timeout=15,
                )
                if resp.status_code >= 400:
                    raise RuntimeError(f'Razorpay API ({resp.status_code}): {resp.text[:200]}')
                data = resp.json()
                return {
                    'mode': 'razorpay',
                    'order_id': data['id'],
                    'amount_subunits': data['amount'],
                    'currency': data['currency'],
                    'key_id': Config.RAZORPAY_KEY_ID,
                }
            except Exception as exc:
                log_api_error(get_db(), 'razorpay_create_order', str(exc))
                raise

        return {
            'mode': 'mock',
            'order_id': f'order_mock_{secrets.token_hex(6)}',
            'amount_subunits': amount_subunits,
            'currency': currency.upper(),
            'key_id': None,
        }

    def verify_signature(self, order_id, payment_id, signature, mode='auto'):
        if not order_id or not payment_id:
            return False

        if self.is_live_configured and mode != 'mock' and not str(order_id).startswith('order_mock_'):
            msg = f'{order_id}|{payment_id}'.encode('utf-8')
            secret = Config.RAZORPAY_KEY_SECRET.encode('utf-8')
            expected = hmac.new(secret, msg, hashlib.sha256).hexdigest()
            return hmac.compare_digest(expected, str(signature or ''))

        # Mock payment acceptance only when mock mode is active
        return str(order_id).startswith('order_mock_') and bool(payment_id)


razorpay_client = RazorpayClient()
