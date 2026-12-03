# FlySmart — Flight Ticket Booking & Intelligent Price Alert Platform

FlySmart is a full-stack flight search, ticket booking, and automated fare-tracking platform built with **React + Vite + Tailwind CSS** on the frontend and **Python Flask + MongoDB + APScheduler / Celery** on the backend.

---

## Core Capabilities

- **Flight Search & Comparison**: Search one-way or round-trip flights by IATA airport codes, dates, passengers, and cabin class; sort by cheapest/fastest/earliest and filter by stops, airlines, and price range. Supports live **Duffel API v2** when `DUFFEL_API_TOKEN` is set, with a clearly labeled **Mock Development Mode** fallback.
- **Offer Revalidation & Verified Booking**: Revalidates flight offer availability and pricing before checkout. Integrates **Razorpay** order creation & HMAC-SHA256 verification (with sandbox/mock fallback when keys are absent). Bookings are only marked `confirmed` after provider confirmation.
- **Intelligent Price Alert Engine**: Track any route with a target fare. An **APScheduler** background job (plus optional **Celery + Redis** worker) periodically checks fares, stores timestamped `price_history` observations, detects `PRICE_DROP`, `TARGET_REACHED`, and `PRICE_INCREASE` events, and prevents duplicate notifications.
- **Multi-Channel Notifications**: Dispatches alerts via **Telegram Bot API**, **SMTP Email**, and **In-App Notifications** with per-user preferences and read/unread tracking.
- **User & Admin Dashboards**: Interactive Recharts price history charts, alert CRUD, booking management, and an RBAC-protected Admin Control Center for users, bookings, alerts, notifications, and API error logs.

---

## Project Structure

```text
FlySmart/ (workspace root)
├── frontend/
│   ├── src/
│   │   ├── components/       # Navbar, Footer, FlightSearchForm, FlightCard, PriceHistoryChart, PriceAlertModal
│   │   ├── pages/            # Landing, SearchResults, FlightDetails, Booking, Bookings, Auth, Profile
│   │   ├── dashboard/        # User DashboardPage & AdminDashboardPage
│   │   ├── layouts/          # MainLayout
│   │   ├── services/         # Axios API client & endpoint wrappers
│   │   ├── context/          # AuthContext, ThemeContext, ToastContext
│   │   ├── data/             # Curated IATA airport catalog & deals
│   │   ├── utils/            # Currency, date, and duration formatters
│   │   └── tests/            # Vitest + React Testing Library specs
│   └── package.json
├── backend/
│   ├── config/               # Settings & MongoDB/mongomock connection
│   ├── models/               # Serialization & schema/error helpers
│   ├── middleware/           # JWT auth, RBAC, rate limiter, input validators
│   ├── integrations/         # Duffel API v2 & Razorpay clients
│   ├── price_tracker/        # Tracker service, APScheduler job, Celery tasks
│   ├── notifications/        # Telegram Bot API, SMTP Email, alert dispatcher
│   ├── controllers/          # Auth, Flight, Booking, Payment, Alert, Notification, Admin
│   ├── routes/               # Flask Blueprints
│   ├── services/             # Password hashing & optional admin seed helper
│   ├── tests/                # Pytest test suite
│   ├── app.py                # Flask app factory & entrypoint
│   └── requirements.txt
├── docker/
│   ├── backend.Dockerfile
│   ├── frontend.Dockerfile
│   └── nginx.conf
├── .github/workflows/ci-cd.yml
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## Environment Variables

Copy `.env.example` to `.env` and fill in the credentials you want to enable:

| Variable | Description | Default / Dev Mode |
| --- | --- | --- |
| `SECRET_KEY`, `JWT_SECRET_KEY` | Flask & JWT signing secrets | Dev fallback (override in prod) |
| `MONGO_URI` | MongoDB Atlas connection string | Empty (`USE_MOCK_DB=true` uses `mongomock`) |
| `MONGO_DB_NAME` | Database name | `flysmart` |
| `DUFFEL_API_TOKEN` | Duffel API access token | Empty (activates mock flight mode) |
| `FLIGHT_DATA_MODE` | `auto` or `mock` | `auto` |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay checkout & HMAC verification keys | Empty (activates mock payment mode) |
| `ENABLE_PRICE_SCHEDULER` | Enable APScheduler background checks | `true` |
| `PRICE_CHECK_INTERVAL_MINUTES` | Interval between price checks | `15` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_DEFAULT_CHAT_ID` | Telegram Bot API token & fallback chat ID | Empty (logs mock dispatch) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | SMTP credentials for email alerts | Empty (logs mock dispatch) |
| `VITE_API_BASE_URL` | Frontend API base URL | `/api` (or `http://localhost:5000/api`) |

---

## Local Development Setup

### 1. Backend (Flask)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
python app.py
```
Optional: seed a demo admin account (`admin@flysmart.local` / `Admin@12345`, configurable via `DEMO_ADMIN_EMAIL` and `DEMO_ADMIN_PASSWORD`):
```bash
python -m services.seed_demo
```

### 2. Frontend (React + Vite)
> Requires Node.js 20+ and npm.
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Running Tests

### Backend (Pytest)
```bash
pytest backend/tests -v
```

### Frontend (Vitest + React Testing Library)
```bash
cd frontend
npm test
```

---

## Docker Compose Deployment

```bash
cp .env.example .env
# Edit .env with your MongoDB Atlas URI (or use bundled mongodb container) and API keys
docker compose up -d --build
```
Services started:
- `frontend` (Nginx serving React build + reverse proxying `/api/` on port `80`)
- `backend` (Flask + Gunicorn on port `5000`)
- `celery_worker` (Celery worker for scalable async price monitoring)
- `mongodb` & `redis`

---

## AWS EC2 Production Deployment

1. Provision an Ubuntu 24.04 LTS EC2 instance with Security Group ports `22`, `80`, and `443` open.
2. Install Docker & Docker Compose plugin on the EC2 host.
3. Clone the repository and configure `.env` with strong `SECRET_KEY` / `JWT_SECRET_KEY`, `MONGO_URI` (MongoDB Atlas), `DUFFEL_API_TOKEN`, `RAZORPAY_*`, `TELEGRAM_BOT_TOKEN`, and `SMTP_*`.
4. Run `docker compose up -d --build`.
5. Configure HTTPS with Let's Encrypt (`certbot`) in front of Nginx or an AWS Application Load Balancer (ALB) terminating TLS.
6. Set GitHub repository secrets (`EC2_HOST`, `EC2_USER`, `EC2_SSH_KEY`) to enable automatic CI/CD deployment in `.github/workflows/ci-cd.yml`.
