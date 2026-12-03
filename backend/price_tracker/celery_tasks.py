from bson import ObjectId
from celery import Celery
from config.database import get_db
from config.settings import Config
from price_tracker.tracker_service import check_single_alert, run_price_check_cycle

celery_app = Celery(
    'flysmart_tasks',
    broker=Config.CELERY_BROKER_URL,
    backend=Config.CELERY_RESULT_BACKEND,
)

celery_app.conf.update(
    task_serializer='json',
    accept_content=['json'],
    result_serializer='json',
    timezone='UTC',
    enable_utc=True,
    beat_schedule={
        'periodic-flight-price-check': {
            'task': 'price_tracker.celery_tasks.check_all_price_alerts_task',
            'schedule': max(60, Config.PRICE_CHECK_INTERVAL_MINUTES * 60),
        }
    },
)


@celery_app.task(name='price_tracker.celery_tasks.check_all_price_alerts_task')
def check_all_price_alerts_task():
    results = run_price_check_cycle()
    return {'processed': len(results)}


@celery_app.task(name='price_tracker.celery_tasks.check_single_alert_task')
def check_single_alert_task(alert_id):
    db = get_db()
    alert = db.price_alerts.find_one({'_id': ObjectId(alert_id)})
    if not alert:
        return {'checked': False, 'error': 'Alert not found'}
    return check_single_alert(alert, db=db)
