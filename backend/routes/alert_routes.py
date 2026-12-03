from flask import Blueprint
from controllers.alert_controller import (
    create_alert,
    delete_alert,
    get_alert,
    get_alert_history,
    list_alerts,
    trigger_alert_check,
    update_alert,
)
from middleware.auth_middleware import jwt_required

alert_bp = Blueprint('alerts', __name__, url_prefix='/api/alerts')

alert_bp.post('')(jwt_required(create_alert))
alert_bp.get('')(jwt_required(list_alerts))
alert_bp.get('/<alert_id>')(jwt_required(get_alert))
alert_bp.put('/<alert_id>')(jwt_required(update_alert))
alert_bp.delete('/<alert_id>')(jwt_required(delete_alert))
alert_bp.get('/<alert_id>/history')(jwt_required(get_alert_history))
alert_bp.post('/<alert_id>/check')(jwt_required(trigger_alert_check))
