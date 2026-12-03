from flask import Blueprint
from controllers.notification_controller import (
    list_notifications,
    mark_all_read,
    mark_notification_read,
)
from middleware.auth_middleware import jwt_required

notification_bp = Blueprint('notifications', __name__, url_prefix='/api/notifications')

notification_bp.get('')(jwt_required(list_notifications))
notification_bp.put('/read-all')(jwt_required(mark_all_read))
notification_bp.put('/<notification_id>/read')(jwt_required(mark_notification_read))
