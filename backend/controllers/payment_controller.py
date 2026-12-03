from flask import g, jsonify, request
from config.database import get_db
from integrations.razorpay_client import razorpay_client
from middleware.validators import validate_positive_number
from models.schemas import serialize_doc, utc_now


def create_payment_order():
    data = request.get_json(silent=True) or {}
    amount = data.get('amount')
    currency = (data.get('currency') or 'INR').strip().upper()
    offer_id = data.get('offer_id')

    if not validate_positive_number(amount):
        return jsonify({'error': 'Valid positive amount is required.'}), 400

    try:
        order = razorpay_client.create_order(amount=amount, currency=currency)
    except Exception as exc:
        return jsonify({'error': f'Failed to create payment order: {exc}'}), 502

    db = get_db()
    payment_doc = {
        'user_id': g.current_user_id,
        'order_id': order['order_id'],
        'payment_id': None,
        'offer_id': offer_id,
        'amount': float(amount),
        'currency': currency,
        'status': 'created',
        'mode': order['mode'],
        'created_at': utc_now(),
    }
    db.payments.insert_one(payment_doc)

    return jsonify(order), 201


def verify_payment():
    data = request.get_json(silent=True) or {}
    order_id = data.get('razorpay_order_id') or data.get('order_id')
    payment_id = data.get('razorpay_payment_id') or data.get('payment_id')
    signature = data.get('razorpay_signature') or data.get('signature')
    mode = data.get('mode', 'auto')

    verified = razorpay_client.verify_signature(
        order_id=order_id,
        payment_id=payment_id,
        signature=signature,
        mode=mode,
    )

    db = get_db()
    if not verified:
        db.payments.update_one(
            {'order_id': order_id, 'user_id': g.current_user_id},
            {'$set': {'status': 'failed'}},
        )
        return jsonify({'verified': False, 'error': 'Payment signature verification failed.'}), 400

    db.payments.update_one(
        {'order_id': order_id, 'user_id': g.current_user_id},
        {'$set': {'payment_id': payment_id, 'status': 'paid', 'verified_at': utc_now()}},
    )
    payment = db.payments.find_one({'order_id': order_id, 'user_id': g.current_user_id})
    return jsonify({
        'verified': True,
        'payment_id': payment_id,
        'payment': serialize_doc(payment),
    }), 200
