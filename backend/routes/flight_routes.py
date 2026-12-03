from flask import Blueprint
from controllers.flight_controller import (
    get_flight_details,
    revalidate_flight_offer,
    search_flights,
)
from middleware.rate_limiter import rate_limit

flight_bp = Blueprint('flights', __name__, url_prefix='/api/flights')

flight_bp.post('/search')(rate_limit(60)(search_flights))
flight_bp.get('/details/<path:offer_id>')(get_flight_details)
flight_bp.post('/revalidate')(revalidate_flight_offer)
