import logging
import os
import sys
from pathlib import Path
from flask import Flask, jsonify
from flask_cors import CORS

_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from config.database import init_db
from config.settings import Config
from price_tracker.scheduler import start_price_scheduler
from routes.admin_routes import admin_bp
from routes.alert_routes import alert_bp
from routes.auth_routes import auth_bp
from routes.booking_routes import booking_bp
from routes.flight_routes import flight_bp
from routes.notification_routes import notification_bp
from routes.payment_routes import payment_bp

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(name)s: %(message)s',
)


def create_app(test_config=None):
    app = Flask(__name__)
    app.config['SECRET_KEY'] = Config.SECRET_KEY
    app.config['TESTING'] = False
    app.debug = Config.FLASK_ENV == 'development'

    if test_config:
        app.config.update(test_config)
        if app.config.get('TESTING'):
            app.debug = False

    CORS(
        app,
        resources={r'/api/*': {'origins': Config.CORS_ORIGINS}},
        supports_credentials=True,
    )

    init_db(app)

    # Register API blueprints
    app.register_blueprint(auth_bp)
    app.register_blueprint(flight_bp)
    app.register_blueprint(booking_bp)
    app.register_blueprint(payment_bp)
    app.register_blueprint(alert_bp)
    app.register_blueprint(notification_bp)
    app.register_blueprint(admin_bp)

    @app.get('/')
    def index():
        return jsonify({
            'service': 'flysmart-backend',
            'status': 'ok',
            'message': 'FlySmart REST API is running. Open the React UI at http://localhost:5173 or check /api/health.',
            'health_url': '/api/health',
        }), 200

    @app.get('/api/health')
    def health():
        return jsonify({
            'status': 'ok',
            'service': 'flysmart-backend',
            'flight_mode': 'duffel' if Config.DUFFEL_API_TOKEN and Config.FLIGHT_DATA_MODE != 'mock' else 'mock',
            'db_mode': 'mongomock' if (Config.USE_MOCK_DB or not Config.MONGO_URI) else 'mongodb',
        }), 200

    @app.errorhandler(404)
    def not_found(_err):
        return jsonify({'error': 'Endpoint not found.'}), 404

    @app.errorhandler(500)
    def server_error(err):
        logging.exception('Unhandled server error: %s', err)
        return jsonify({'error': 'Internal server error.'}), 500

    # Avoid starting duplicate schedulers under Werkzeug debug reloader
    if not app.config.get('TESTING'):
        is_reloader = os.environ.get('WERKZEUG_RUN_MAIN') == 'true'
        if not app.debug or is_reloader:
            start_price_scheduler(app)

    return app


app = create_app()

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=Config.PORT, debug=(Config.FLASK_ENV == 'development'))
