from flask import Blueprint
from controllers.auth_controller import (
    forgot_password,
    get_google_config,
    get_me,
    google_login_user,
    login_user,
    logout_user,
    register_user,
    reset_password,
    update_profile,
)
from middleware.auth_middleware import jwt_required
from middleware.rate_limiter import rate_limit

auth_bp = Blueprint('auth', __name__, url_prefix='/api/auth')

auth_bp.post('/register')(rate_limit(30)(register_user))
auth_bp.post('/login')(rate_limit(40)(login_user))
auth_bp.get('/google-config')(get_google_config)
auth_bp.post('/google')(rate_limit(40)(google_login_user))
auth_bp.post('/logout')(jwt_required(logout_user))
auth_bp.post('/forgot-password')(rate_limit(20)(forgot_password))
auth_bp.post('/reset-password')(rate_limit(20)(reset_password))
auth_bp.get('/me')(jwt_required(get_me))
auth_bp.put('/profile')(jwt_required(update_profile))
