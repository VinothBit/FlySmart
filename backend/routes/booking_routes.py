from flask import Blueprint
from controllers.booking_controller import (
    cancel_booking,
    create_booking,
    get_booking,
    list_bookings,
)
from middleware.auth_middleware import jwt_required

booking_bp = Blueprint('bookings', __name__, url_prefix='/api/bookings')

booking_bp.post('/create')(jwt_required(create_booking))
booking_bp.get('')(jwt_required(list_bookings))
booking_bp.get('/<booking_id>')(jwt_required(get_booking))
booking_bp.post('/cancel')(jwt_required(cancel_booking))
