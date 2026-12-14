from collections import Counter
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
        'total_activities': db.user_activity.count_documents({}),
        'active_alerts': db.price_alerts.count_documents({'alert_status': 'active'}),
        'total_notifications': db.notifications.count_documents({}),
        'api_errors': db.api_errors.count_documents({}),
    }
    return jsonify({'stats': stats}), 200


def get_admin_users():
    db = get_db()
    users = list(db.users.find({}).sort('created_at', -1))
    alert_counts = Counter(a.get('user_id') for a in db.price_alerts.find({}, {'user_id': 1}))
    activity_counts = Counter(a.get('user_id') for a in db.user_activity.find({}, {'user_id': 1}))
    enriched = []
    for u in users:
        data = serialize_user(u)
        uid = data.get('id')
        data['alerts_count'] = alert_counts.get(uid, 0)
        data['activity_count'] = activity_counts.get(uid, 0)
        enriched.append(data)
    return jsonify({'users': enriched}), 200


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
    users_map = {str(u['_id']): u for u in db.users.find({}, {'name': 1, 'email': 1})}
    alerts = []
    for d in docs:
        item = serialize_doc(d)
        owner = users_map.get(item.get('user_id'))
        item['user_name'] = owner.get('name', '') if owner else ''
        item['user_email'] = owner.get('email', '') if owner else ''
        alerts.append(item)
    return jsonify({'alerts': alerts}), 200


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


def get_admin_activity():
    db = get_db()
    query = {}
    user_id = (request.args.get('user_id') or '').strip()
    if user_id:
        query['user_id'] = user_id
    docs = list(db.user_activity.find(query).sort('created_at', -1).limit(200))
    return jsonify({'activities': [serialize_doc(d) for d in docs]}), 200
