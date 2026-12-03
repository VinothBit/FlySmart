import time
from collections import defaultdict, deque
from functools import wraps
from flask import current_app, jsonify, request
from config.settings import Config

_REQUEST_WINDOWS = defaultdict(deque)


def reset_rate_limits():
    _REQUEST_WINDOWS.clear()


def rate_limit(max_per_minute=None):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if current_app.config.get('TESTING') and not current_app.config.get('ENFORCE_RATE_LIMIT'):
                return fn(*args, **kwargs)

            limit = max_per_minute or Config.RATE_LIMIT_PER_MINUTE
            client_ip = request.headers.get('X-Forwarded-For', request.remote_addr or 'local').split(',')[0].strip()
            key = f'{client_ip}:{request.endpoint}'
            now = time.time()
            window = _REQUEST_WINDOWS[key]

            while window and window[0] < now - 60.0:
                window.popleft()

            if len(window) >= limit:
                return jsonify({'error': 'Too many requests. Please slow down.'}), 429

            window.append(now)
            return fn(*args, **kwargs)

        return wrapper

    return decorator
