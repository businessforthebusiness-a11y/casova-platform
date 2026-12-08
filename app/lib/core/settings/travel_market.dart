import 'package:flutter/widgets.dart';

import '../localization/app_strings.dart';

enum TravelMarket {
  italy('IT', 'market_italy', 'EUR', [
    'rome',
    'milan',
    'bologna',
    'turin',
    'florence',
    'naples',
    'padua',
    'bolzano',
  ]),
  france('FR', 'market_france', 'EUR', [
    'paris',
    'lyon',
    'marseille',
    'toulouse',
    'lille',
    'bordeaux',
    'nice',
    'strasbourg',
  ]),
  unitedKingdom('GB', 'market_uk', 'GBP', [
    'london',
    'manchester',
    'birmingham',
    'edinburgh',
    'bristol',
    'leeds',
    'glasgow',
    'oxford',
  ]);

  const TravelMarket(
    this.code,
    this.labelKey,
    this.defaultCurrency,
    this.cityKeys,
  );

  final String code;
  final String labelKey;
  final String defaultCurrency;
  final List<String> cityKeys;

  static TravelMarket fromCode(String? code) => values.firstWhere(
    (market) => market.code == code,
    orElse: () => TravelMarket.italy,
  );

  static TravelMarket forLocale(Locale locale) => switch (locale.languageCode) {
    'fr' => TravelMarket.france,
    'it' => TravelMarket.italy,
    _ => TravelMarket.unitedKingdom,
  };

  String label(AppStrings strings) => strings.text(labelKey);
}

const cityAirportCodes = <String, String>{
  'rome': 'FCO',
  'milan': 'MXP',
  'bologna': 'BLQ',
  'turin': 'TRN',
  'florence': 'FLR',
  'naples': 'NAP',
  'padua': 'VCE',
  'bolzano': 'BZO',
  'paris': 'CDG',
  'lyon': 'LYS',
  'marseille': 'MRS',
  'toulouse': 'TLS',
  'lille': 'LIL',
  'bordeaux': 'BOD',
  'nice': 'NCE',
  'strasbourg': 'SXB',
  'london': 'LHR',
  'manchester': 'MAN',
  'birmingham': 'BHX',
  'edinburgh': 'EDI',
  'bristol': 'BRS',
  'leeds': 'LBA',
  'glasgow': 'GLA',
  'oxford': 'LHR',
};

const cityCoordinates = <String, ({double lat, double lon})>{
  'rome': (lat: 41.9028, lon: 12.4964),
  'milan': (lat: 45.4642, lon: 9.1900),
  'bologna': (lat: 44.4949, lon: 11.3426),
  'turin': (lat: 45.0703, lon: 7.6869),
  'florence': (lat: 43.7696, lon: 11.2558),
  'naples': (lat: 40.8518, lon: 14.2681),
  'padua': (lat: 45.4064, lon: 11.8768),
  'bolzano': (lat: 46.4983, lon: 11.3548),
  'paris': (lat: 48.8566, lon: 2.3522),
  'lyon': (lat: 45.7640, lon: 4.8357),
  'marseille': (lat: 43.2965, lon: 5.3698),
  'toulouse': (lat: 43.6047, lon: 1.4442),
  'lille': (lat: 50.6292, lon: 3.0573),
  'bordeaux': (lat: 44.8378, lon: -0.5792),
  'nice': (lat: 43.7102, lon: 7.2620),
  'strasbourg': (lat: 48.5734, lon: 7.7521),
  'london': (lat: 51.5072, lon: -0.1276),
  'manchester': (lat: 53.4808, lon: -2.2426),
  'birmingham': (lat: 52.4862, lon: -1.8904),
  'edinburgh': (lat: 55.9533, lon: -3.1883),
  'bristol': (lat: 51.4545, lon: -2.5879),
  'leeds': (lat: 53.8008, lon: -1.5491),
  'glasgow': (lat: 55.8642, lon: -4.2518),
  'oxford': (lat: 51.7520, lon: -1.2577),
};

String? airportCodeForInput(String input, AppStrings strings) {
  final normalized = _normalize(input);
  if (RegExp(r'^[a-z]{3}$').hasMatch(normalized)) {
    return normalized.toUpperCase();
  }

  for (final entry in cityAirportCodes.entries) {
    final translatedName = strings.text(entry.key);
    if (_normalize(translatedName) == normalized || entry.key == normalized) {
      return entry.value;
    }
  }

  const aliases = <String, String>{
    'roma': 'FCO',
    'milano': 'MXP',
    'torino': 'TRN',
    'firenze': 'FLR',
    'napoli': 'NAP',
    'padova': 'VCE',
    'parigi': 'CDG',
    'lione': 'LYS',
    'marsiglia': 'MRS',
    'tolosa': 'TLS',
    'lilla': 'LIL',
    'nizza': 'NCE',
    'strasburgo': 'SXB',
    'londres': 'LHR',
    'londra': 'LHR',
    'edimburgo': 'EDI',
    'édimbourg': 'EDI',
    'bologne': 'BLQ',
  };
  return aliases[normalized];
}

String _normalize(String value) =>
    value.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');
