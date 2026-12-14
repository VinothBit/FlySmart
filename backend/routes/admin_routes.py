from flask import Blueprint
from controllers.admin_controller import (
    get_admin_activity,
    get_admin_alerts,
    get_admin_auth_logs,
    get_admin_dashboard,
    get_admin_errors,
    get_admin_notifications,
    get_admin_users,
    update_admin_user,
)
from middleware.auth_middleware import admin_required

admin_bp = Blueprint('admin', __name__, url_prefix='/api/admin')

admin_bp.get('/dashboard')(admin_required(get_admin_dashboard))
admin_bp.get('/users')(admin_required(get_admin_users))
admin_bp.put('/users/<user_id>')(admin_required(update_admin_user))
admin_bp.get('/alerts')(admin_required(get_admin_alerts))
admin_bp.get('/notifications')(admin_required(get_admin_notifications))
admin_bp.get('/errors')(admin_required(get_admin_errors))
admin_bp.get('/auth-logs')(admin_required(get_admin_auth_logs))
admin_bp.get('/activity')(admin_required(get_admin_activity))
