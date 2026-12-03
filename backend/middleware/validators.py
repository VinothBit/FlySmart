import re
from datetime import datetime

EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
IATA_RE = re.compile(r'^[A-Z]{3}$')


def validate_email(email):
    return bool(email and EMAIL_RE.match(str(email).strip()))


def validate_iata(code):
    return bool(code and IATA_RE.match(str(code).strip().upper()))


def validate_iso_date(date_str):
    if not date_str:
        return False
    try:
        datetime.strptime(str(date_str).strip(), '%Y-%m-%d')
        return True
    except ValueError:
        return False


def validate_positive_number(value):
    try:
        return float(value) > 0
    except (TypeError, ValueError):
        return False
