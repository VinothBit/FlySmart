"""Optional development seed helper for creating a local demo admin and sample data."""
import os
from config.database import get_db, init_db
from models.schemas import default_notification_preferences, utc_now
from services.password_service import hash_password


def seed_admin_user():
    init_db()
    db = get_db()
    admin_email = os.getenv('DEMO_ADMIN_EMAIL', 'admin@flysmart.local').lower()
    admin_password = os.getenv('DEMO_ADMIN_PASSWORD', 'Admin@12345')

    if db.users.find_one({'email': admin_email}):
        print(f'Admin user {admin_email} already exists.')
        return

    pw_hash = hash_password(admin_password)
    res = db.users.insert_one({
        'name': 'FlySmart Admin',
        'email': admin_email,
        'password_hash': pw_hash,
        'phone': '+91 90000 00000',
        'role': 'admin',
        'is_active': True,
        'notification_preferences': default_notification_preferences(),
        'created_at': utc_now(),
        'updated_at': utc_now(),
    })
    db.users.update_one({'_id': res.inserted_id}, {'$set': {'user_id': str(res.inserted_id)}})
    print(f'Seeded admin user: {admin_email}')


if __name__ == '__main__':
    seed_admin_user()
