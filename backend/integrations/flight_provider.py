from config.settings import Config
from integrations.duffel_client import duffel_client
from integrations.serpapi_flights_client import serpapi_client


def get_active_flight_mode():
    if Config.FLIGHT_DATA_MODE == 'mock':
        return 'mock'
    if serpapi_client.is_configured:
        return 'google_flights'
    if duffel_client.is_live_configured:
        return 'duffel'
    return 'mock'


def fetch_flight_offers(
    origin,
    destination,
    departure_date,
    return_date=None,
    passengers=1,
    cabin_class='economy',
    price_jitter=False,
    use_cache=True,
):
    """Route flight fare lookups to real-time SerpApi Google Flights first, then Duffel, then mock."""
    if serpapi_client.is_configured:
        return serpapi_client.search_offers(
            origin=origin,
            destination=destination,
            departure_date=departure_date,
            return_date=return_date,
            cabin_class=cabin_class,
            use_cache=use_cache,
        )

    return duffel_client.search_offers(
        origin=origin,
        destination=destination,
        departure_date=departure_date,
        return_date=return_date,
        passengers=passengers,
        cabin_class=cabin_class,
        price_jitter=price_jitter,
    )
