from flask import Blueprint
from controllers.payment_controller import create_payment_order, verify_payment
from middleware.auth_middleware import jwt_required

payment_bp = Blueprint('payments', __name__, url_prefix='/api/payments')

payment_bp.post('/create-order')(jwt_required(create_payment_order))
payment_bp.post('/verify')(jwt_required(verify_payment))
