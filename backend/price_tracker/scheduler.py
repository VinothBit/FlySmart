import logging
from apscheduler.schedulers.background import BackgroundScheduler
from config.settings import Config
from price_tracker.tracker_service import run_price_check_cycle

logger = logging.getLogger(__name__)

_scheduler = None


def start_price_scheduler(app=None):
    global _scheduler
    if not Config.ENABLE_PRICE_SCHEDULER:
        logger.info('Price scheduler disabled by configuration.')
        return None
    if app and app.config.get('TESTING'):
        return None
    if _scheduler and _scheduler.running:
        return _scheduler

    interval_minutes = max(1, Config.PRICE_CHECK_INTERVAL_MINUTES)
    _scheduler = BackgroundScheduler(daemon=True)
    _scheduler.add_job(
        func=run_price_check_cycle,
        trigger='interval',
        minutes=interval_minutes,
        id='flysmart_price_monitor',
        replace_existing=True,
        max_instances=1,
    )
    _scheduler.start()
    logger.info('APScheduler started: checking active price alerts every %d minute(s).', interval_minutes)
    return _scheduler


def stop_price_scheduler():
    global _scheduler
    if _scheduler and _scheduler.running:
        _scheduler.shutdown(wait=False)
        _scheduler = None
