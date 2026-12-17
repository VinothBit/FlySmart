from flask import Blueprint
from controllers.auth_controller import (
    admin_login,
    admin_verify_otp,
    forgot_password,
    get_google_config,
    get_me,
    google_login_user,
    login_user,
    logout_user,
    register_user,
    reset_password,
    update_admin_security,
    update_profile,
    verify_login_otp,
)
from middleware.auth_middleware import admin_required, jwt_required
from middleware.rate_limiter import rate_limit

auth_bp = Blueprint('auth', __name__, url_prefix='/api/auth')

auth_bp.post('/register')(rate_limit(30)(register_user))
auth_bp.post('/login')(rate_limit(40)(login_user))
auth_bp.post('/verify-otp')(rate_limit(20)(verify_login_otp))
auth_bp.post('/admin/login')(rate_limit(20)(admin_login))
auth_bp.post('/admin/verify-otp')(rate_limit(20)(admin_verify_otp))
auth_bp.put('/admin/security')(jwt_required(admin_required(update_admin_security)))
auth_bp.get('/google-config')(get_google_config)
auth_bp.post('/google')(rate_limit(40)(google_login_user))
auth_bp.post('/logout')(jwt_required(logout_user))
auth_bp.post('/forgot-password')(rate_limit(20)(forgot_password))
auth_bp.post('/reset-password')(rate_limit(20)(reset_password))
auth_bp.get('/me')(jwt_required(get_me))
auth_bp.put('/profile')(jwt_required(update_profile))
