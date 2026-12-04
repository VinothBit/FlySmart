from bson import ObjectId
from flask import g, jsonify, request
from config.database import get_db
from integrations.duffel_client import duffel_client
from models.schemas import serialize_doc, utc_now


def create_booking():
    data = request.get_json(silent=True) or {}
    offer_id = (data.get('provider_offer_id') or '').strip()
    passengers = data.get('passenger_details') or []
    payment_id = data.get('payment_id')
    payment_order_id = data.get('payment_order_id')

    if not offer_id:
        return jsonify({'error': 'provider_offer_id is required.'}), 400
    if not isinstance(passengers, list) or len(passengers) == 0:
        return jsonify({'error': 'At least one passenger is required.'}), 400

    db = get_db()

    # Verify payment record exists and is paid before confirming booking
    if payment_order_id:
        payment = db.payments.find_one({
            'order_id': payment_order_id,
            'user_id': g.current_user_id,
            'status': 'paid',
        })
        if not payment:
            return jsonify({'error': 'Verified payment is required before creating booking.'}), 402
        payment_status = 'paid'
    else:
        return jsonify({'error': 'payment_order_id with verified payment is required.'}), 402

    # Revalidate flight offer freshness before placing provider order
    cached_offer = db.flights.find_one({'provider_offer_id': offer_id}) or data.get('flight_details')
    reval = duffel_client.revalidate_offer(offer_id, cached_offer=cached_offer)
    if not reval['valid'] or not reval['offer']:
        return jsonify({'error': 'Flight offer has expired or is no longer available.'}), 409

    active_offer = reval['offer']
    total_amount = float(active_offer.get('price', 0))
    currency = active_offer.get('currency', 'INR')
    provider_amount = float(active_offer.get('provider_price', total_amount))
    provider_currency = active_offer.get('provider_currency', currency)

    provider_res = duffel_client.create_order(
        offer_id=offer_id,
        passengers=passengers,
        total_amount=provider_amount,
        currency=provider_currency,
        provider_passenger_ids=active_offer.get('provider_passenger_ids'),
    )

    if not provider_res.get('confirmed'):
        # Never claim confirmed unless provider confirms the order
        failed_doc = {
            'user_id': g.current_user_id,
            'provider_order_id': None,
            'booking_reference': None,
            'flight_details': active_offer,
            'passenger_details': passengers,
            'total_amount': total_amount,
            'currency': currency,
            'booking_status': 'failed',
            'payment_status': payment_status,
            'payment_id': payment_id,
            'created_at': utc_now(),
        }
        inserted = db.bookings.insert_one(failed_doc)
        failed_doc['_id'] = inserted.inserted_id
        return jsonify({
            'error': provider_res.get('error', 'Provider could not confirm the order.'),
            'booking': serialize_doc(failed_doc),
        }), 502

    booking_doc = {
        'user_id': g.current_user_id,
        'provider_order_id': provider_res['provider_order_id'],
        'booking_reference': provider_res['booking_reference'],
        'flight_details': active_offer,
        'passenger_details': passengers,
        'total_amount': total_amount,
        'currency': currency,
        'booking_status': 'confirmed',
        'payment_status': payment_status,
        'payment_id': payment_id,
        'provider_mode': provider_res.get('mode', 'mock'),
        'created_at': utc_now(),
    }
    inserted = db.bookings.insert_one(booking_doc)
    booking_doc['_id'] = inserted.inserted_id

    return jsonify({
        'message': 'Booking confirmed by provider.',
        'booking': serialize_doc(booking_doc),
    }), 201


def list_bookings():
    db = get_db()
    docs = list(db.bookings.find({'user_id': g.current_user_id}).sort('created_at', -1))
    return jsonify({'bookings': [serialize_doc(d) for d in docs]}), 200


def get_booking(booking_id):
    db = get_db()
    try:
        oid = ObjectId(booking_id)
    except Exception:
        return jsonify({'error': 'Invalid booking ID.'}), 400

    doc = db.bookings.find_one({'_id': oid})
    if not doc:
        return jsonify({'error': 'Booking not found.'}), 404
    if doc['user_id'] != g.current_user_id and g.current_user.get('role') != 'admin':
        return jsonify({'error': 'Unauthorized access to this booking.'}), 403

    return jsonify({'booking': serialize_doc(doc)}), 200


def cancel_booking():
    data = request.get_json(silent=True) or {}
    booking_id = data.get('booking_id')
    if not booking_id:
        return jsonify({'error': 'booking_id is required.'}), 400

    db = get_db()
    try:
        oid = ObjectId(booking_id)
    except Exception:
        return jsonify({'error': 'Invalid booking ID.'}), 400

    booking = db.bookings.find_one({'_id': oid})
    if not booking:
        return jsonify({'error': 'Booking not found.'}), 404
    if booking['user_id'] != g.current_user_id and g.current_user.get('role') != 'admin':
        return jsonify({'error': 'Unauthorized access to cancel this booking.'}), 403
    if booking.get('booking_status') == 'cancelled':
        return jsonify({'message': 'Booking is already cancelled.', 'booking': serialize_doc(booking)}), 200

    provider_order_id = booking.get('provider_order_id')
    if provider_order_id:
        cancel_res = duffel_client.cancel_order(provider_order_id)
        if not cancel_res.get('cancelled'):
            return jsonify({'error': cancel_res.get('error', 'Provider cancellation failed.')}), 502

    db.bookings.update_one(
        {'_id': oid},
        {'$set': {'booking_status': 'cancelled', 'cancelled_at': utc_now()}},
    )
    updated = db.bookings.find_one({'_id': oid})
    return jsonify({'message': 'Booking cancelled.', 'booking': serialize_doc(updated)}), 200
