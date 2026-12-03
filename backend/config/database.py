import logging
import mongomock
from pymongo import MongoClient, ASCENDING, DESCENDING
from config.settings import Config

logger = logging.getLogger(__name__)

_client = None
_db = None


def init_db(app=None, force_mock=False):
    global _client, _db

    use_mock = force_mock or Config.USE_MOCK_DB or not Config.MONGO_URI
    if app and app.config.get('TESTING'):
        use_mock = True

    if use_mock:
        logger.info('Initializing FlySmart database in mongomock development/test mode.')
        _client = mongomock.MongoClient()
    else:
        logger.info('Connecting to MongoDB Atlas database "%s".', Config.MONGO_DB_NAME)
        _client = MongoClient(Config.MONGO_URI, serverSelectionTimeoutMS=8000)

    _db = _client[Config.MONGO_DB_NAME]
    _ensure_indexes(_db)
    return _db


def _ensure_indexes(db):
    db.users.create_index([('email', ASCENDING)], unique=True)
    db.flights.create_index([('provider_offer_id', ASCENDING)], unique=True)
    db.bookings.create_index([('user_id', ASCENDING), ('created_at', DESCENDING)])
    db.price_alerts.create_index([('user_id', ASCENDING), ('created_at', DESCENDING)])
    db.price_alerts.create_index([('alert_status', ASCENDING)])
    db.price_history.create_index([('alert_id', ASCENDING), ('recorded_at', ASCENDING)])
    db.notifications.create_index([('user_id', ASCENDING), ('created_at', DESCENDING)])
    db.payments.create_index([('order_id', ASCENDING)])
    db.api_errors.create_index([('created_at', DESCENDING)])


def get_db():
    global _db
    if _db is None:
        return init_db()
    return _db


def set_db(db_instance):
    global _db
    _db = db_instance
    if _db is not None:
        _ensure_indexes(_db)
