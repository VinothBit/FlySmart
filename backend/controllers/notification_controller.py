from bson import ObjectId
from flask import g, jsonify, request
from config.database import get_db
from models.schemas import get_client_ip, log_user_activity, serialize_doc


def list_notifications():
    db = get_db()
    rows = list(
        db.notifications.find({'user_id': g.current_user_id}).sort('created_at', -1).limit(100)
    )
    return jsonify({'notifications': [serialize_doc(r) for r in rows]}), 200


def mark_notification_read(notification_id):
    db = get_db()
    try:
        oid = ObjectId(notification_id)
    except Exception:
        return jsonify({'error': 'Invalid notification ID.'}), 400

    notif = db.notifications.find_one({'_id': oid})
    if not notif:
        return jsonify({'error': 'Notification not found.'}), 404
    if notif['user_id'] != g.current_user_id:
        return jsonify({'error': 'Unauthorized.'}), 403

    db.notifications.update_one({'_id': oid}, {'$set': {'read_status': True}})
    log_user_activity(
        db=db,
        user=getattr(g, 'current_user', None),
        action='read_notification',
        description='Marked notification as read',
        metadata={'notification_id': str(oid)},
        ip_address=get_client_ip(request),
    )
    updated = db.notifications.find_one({'_id': oid})
    return jsonify({'notification': serialize_doc(updated)}), 200


def mark_all_read():
    db = get_db()
    db.notifications.update_many(
        {'user_id': g.current_user_id, 'read_status': False},
        {'$set': {'read_status': True}},
    )
    log_user_activity(
        db=db,
        user=getattr(g, 'current_user', None),
        action='read_all_notifications',
        description='Marked all notifications as read',
        ip_address=get_client_ip(request),
    )
    return jsonify({'message': 'All notifications marked as read.'}), 200
