import logging
import requests
from config.database import get_db
from config.settings import Config
from models.schemas import log_api_error

logger = logging.getLogger(__name__)


def send_telegram_message(chat_id, message):
    token = Config.TELEGRAM_BOT_TOKEN
    target_chat = (chat_id or Config.TELEGRAM_DEFAULT_CHAT_ID or '').strip()

    if not token or not target_chat:
        logger.info('[Telegram Mock] To=%s | Message=%s', target_chat or 'unconfigured', message)
        return {'sent': False, 'status': 'mock_logged', 'channel': 'telegram'}

    url = f'https://api.telegram.org/bot{token}/sendMessage'
    try:
        resp = requests.post(
            url,
            json={'chat_id': target_chat, 'text': message},
            timeout=10,
        )
        if resp.status_code >= 400:
            err_msg = f'Telegram API error ({resp.status_code}): {resp.text[:200]}'
            logger.warning(err_msg)
            log_api_error(get_db(), 'telegram', err_msg, {'chat_id': target_chat})
            return {'sent': False, 'status': 'failed', 'error': err_msg, 'channel': 'telegram'}

        return {'sent': True, 'status': 'delivered', 'channel': 'telegram'}
    except Exception as exc:
        logger.warning('Telegram send failed: %s', exc)
        log_api_error(get_db(), 'telegram', str(exc), {'chat_id': target_chat})
        return {'sent': False, 'status': 'failed', 'error': str(exc), 'channel': 'telegram'}
