import logging
from werkzeug.security import check_password_hash, generate_password_hash

logger = logging.getLogger(__name__)

try:
    import bcrypt  # type: ignore
    _HAS_BCRYPT = True
except ImportError as exc:
    bcrypt = None
    _HAS_BCRYPT = False
    logger.warning('Native bcrypt unavailable (%s); falling back to Werkzeug PBKDF2 hashing.', exc)


def hash_password(plain_password: str) -> str:
    if _HAS_BCRYPT:
        return bcrypt.hashpw(plain_password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
    return generate_password_hash(plain_password, method='pbkdf2:sha256')


def verify_password(plain_password: str, stored_hash: str) -> bool:
    if not stored_hash:
        return False
    if stored_hash.startswith(('$2a$', '$2b$', '$2y$')):
        if not _HAS_BCRYPT:
            return False
        return bcrypt.checkpw(plain_password.encode('utf-8'), stored_hash.encode('utf-8'))
    return check_password_hash(stored_hash, plain_password)
