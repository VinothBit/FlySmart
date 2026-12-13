AIRLINE_URLS_BY_CODE = {
    '6E': 'https://www.goindigo.in/',
    'AI': 'https://www.airindia.com/',
    'UK': 'https://www.airindia.com/',
    'IX': 'https://www.airindiaexpress.com/',
    'QP': 'https://www.akasaair.com/',
    'SG': 'https://www.spicejet.com/',
    '9I': 'https://www.allianceair.in/',
    'S5': 'https://www.starair.in/',
    'EK': 'https://www.emirates.com/',
    'EY': 'https://www.etihad.com/',
    'QR': 'https://www.qatarairways.com/',
    'FZ': 'https://www.flydubai.com/',
    'G9': 'https://www.airarabia.com/',
    'WY': 'https://www.omanair.com/',
    'GF': 'https://www.gulfair.com/',
    'KU': 'https://www.kuwaitairways.com/',
    'SV': 'https://www.saudia.com/',
    'SQ': 'https://www.singaporeair.com/',
    'TR': 'https://www.flyscoot.com/',
    'MH': 'https://www.malaysiaairlines.com/',
    'AK': 'https://www.airasia.com/',
    'TG': 'https://www.thaiairways.com/',
    'UL': 'https://www.srilankan.com/',
    'VN': 'https://www.vietnamairlines.com/',
    'VJ': 'https://www.vietjetair.com/',
    'CX': 'https://www.cathaypacific.com/',
    'BA': 'https://www.britishairways.com/',
    'LH': 'https://www.lufthansa.com/',
    'AF': 'https://www.airfrance.com/',
    'KL': 'https://www.klm.com/',
    'TK': 'https://www.turkishairlines.com/',
    'LX': 'https://www.swiss.com/',
    'VS': 'https://www.virginatlantic.com/',
    'AA': 'https://www.aa.com/',
    'UA': 'https://www.united.com/',
    'DL': 'https://www.delta.com/',
    'AC': 'https://www.aircanada.com/',
    'QF': 'https://www.qantas.com/',
    'NH': 'https://www.ana.co.jp/',
    'JL': 'https://www.jal.co.jp/',
    'KE': 'https://www.koreanair.com/',
}

AIRLINE_URLS_BY_NAME = {
    'indigo': 'https://www.goindigo.in/',
    'air india': 'https://www.airindia.com/',
    'vistara': 'https://www.airindia.com/',
    'air india express': 'https://www.airindiaexpress.com/',
    'akasa air': 'https://www.akasaair.com/',
    'spicejet': 'https://www.spicejet.com/',
    'alliance air': 'https://www.allianceair.in/',
    'star air': 'https://www.starair.in/',
    'emirates': 'https://www.emirates.com/',
    'etihad airways': 'https://www.etihad.com/',
    'qatar airways': 'https://www.qatarairways.com/',
    'flydubai': 'https://www.flydubai.com/',
    'air arabia': 'https://www.airarabia.com/',
    'oman air': 'https://www.omanair.com/',
    'gulf air': 'https://www.gulfair.com/',
    'kuwait airways': 'https://www.kuwaitairways.com/',
    'saudia': 'https://www.saudia.com/',
    'singapore airlines': 'https://www.singaporeair.com/',
    'scoot': 'https://www.flyscoot.com/',
    'malaysia airlines': 'https://www.malaysiaairlines.com/',
    'airasia': 'https://www.airasia.com/',
    'thai airways': 'https://www.thaiairways.com/',
    'srilankan airlines': 'https://www.srilankan.com/',
    'vietnam airlines': 'https://www.vietnamairlines.com/',
    'vietjet': 'https://www.vietjetair.com/',
    'cathay pacific': 'https://www.cathaypacific.com/',
    'british airways': 'https://www.britishairways.com/',
    'lufthansa': 'https://www.lufthansa.com/',
    'air france': 'https://www.airfrance.com/',
    'klm': 'https://www.klm.com/',
    'turkish airlines': 'https://www.turkishairlines.com/',
    'swiss': 'https://www.swiss.com/',
    'virgin atlantic': 'https://www.virginatlantic.com/',
    'american airlines': 'https://www.aa.com/',
    'united airlines': 'https://www.united.com/',
    'delta air lines': 'https://www.delta.com/',
    'air canada': 'https://www.aircanada.com/',
    'qantas': 'https://www.qantas.com/',
    'ana': 'https://www.ana.co.jp/',
    'japan airlines': 'https://www.jal.co.jp/',
    'korean air': 'https://www.koreanair.com/',
}


def get_airline_url(airline=None, flight_number=None):
    """Return the official carrier website URL for an airline or flight number."""
    if flight_number:
        code = str(flight_number).strip().upper().replace('-', ' ').split()[0]
        if code in AIRLINE_URLS_BY_CODE:
            return AIRLINE_URLS_BY_CODE[code]
    if airline:
        name = str(airline).strip().lower()
        if name in AIRLINE_URLS_BY_NAME:
            return AIRLINE_URLS_BY_NAME[name]
        for key, url in AIRLINE_URLS_BY_NAME.items():
            if key in name:
                return url
    return None
