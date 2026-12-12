from bson import ObjectId
from flask import jsonify, request
from config.database import get_db
from models.schemas import serialize_doc, serialize_user


def get_admin_dashboard():
    db = get_db()
    stats = {
        'total_users': db.users.count_documents({}),
        'online_users': db.users.count_documents({'is_online': True}),
        'total_logins': db.auth_logs.count_documents({'event': {'$in': ['login', 'register']}}),
        'total_logouts': db.auth_logs.count_documents({'event': 'logout'}),
        'active_alerts': db.price_alerts.count_documents({'alert_status': 'active'}),
        'total_notifications': db.notifications.count_documents({}),
        'api_errors': db.api_errors.count_documents({}),
    }
    return jsonify({'stats': stats}), 200


def get_admin_users():
    db = get_db()
    users = list(db.users.find({}).sort('created_at', -1))
    return jsonify({'users': [serialize_user(u) for u in users]}), 200


def update_admin_user(user_id):
    db = get_db()
    try:
        oid = ObjectId(user_id)
    except Exception:
        return jsonify({'error': 'Invalid user ID.'}), 400

    user = db.users.find_one({'_id': oid})
    if not user:
        return jsonify({'error': 'User not found.'}), 404

    data = request.get_json(silent=True) or {}
    updates = {}
    if 'is_active' in data:
        updates['is_active'] = bool(data['is_active'])
    if 'role' in data and data['role'] in ('user', 'admin'):
        updates['role'] = data['role']

    if updates:
        db.users.update_one({'_id': oid}, {'$set': updates})
    updated = db.users.find_one({'_id': oid})
    return jsonify({'user': serialize_user(updated)}), 200


def get_admin_alerts():
    db = get_db()
    docs = list(db.price_alerts.find({}).sort('created_at', -1).limit(200))
    return jsonify({'alerts': [serialize_doc(d) for d in docs]}), 200


def get_admin_notifications():
    db = get_db()
    docs = list(db.notifications.find({}).sort('created_at', -1).limit(200))
    return jsonify({'notifications': [serialize_doc(d) for d in docs]}), 200


def get_admin_errors():
    db = get_db()
    docs = list(db.api_errors.find({}).sort('created_at', -1).limit(100))
    return jsonify({'errors': [serialize_doc(d) for d in docs]}), 200


def get_admin_auth_logs():
    db = get_db()
    docs = list(db.auth_logs.find({}).sort('created_at', -1).limit(200))
    return jsonify({'logs': [serialize_doc(d) for d in docs]}), 200
