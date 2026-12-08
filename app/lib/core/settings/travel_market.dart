import 'package:flutter/widgets.dart';

import '../localization/app_strings.dart';

enum TravelMarket {
  worldwide('WW', 'market_worldwide', 'USD', [
    'cairo',
    'dubai',
    'riyadh',
    'jeddah',
    'doha',
    'kuwait_city',
    'manama',
    'muscat',
    'abu_dhabi',
    'alexandria',
    'sharm_el_sheikh',
    'istanbul',
    'rome',
    'paris',
    'london',
    'barcelona',
    'madrid',
    'berlin',
    'amsterdam',
    'new_york',
    'tokyo',
  ]),
  egypt('EG', 'market_egypt', 'EGP', [
    'cairo',
    'alexandria',
    'sharm_el_sheikh',
    'hurghada',
    'luxor',
    'aswan',
  ]),
  uae('AE', 'market_uae', 'AED', [
    'dubai',
    'abu_dhabi',
    'sharjah',
  ]),
  saudiArabia('SA', 'market_sa', 'SAR', [
    'riyadh',
    'jeddah',
    'dammam',
    'medina',
  ]),
  qatar('QA', 'market_qa', 'QAR', [
    'doha',
  ]),
  kuwait('KW', 'market_kw', 'KWD', [
    'kuwait_city',
  ]),
  bahrain('BH', 'market_bh', 'BHD', [
    'manama',
  ]),
  oman('OM', 'market_om', 'OMR', [
    'muscat',
    'salalah',
  ]),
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
    orElse: () => TravelMarket.worldwide,
  );

  static TravelMarket forLocale(Locale locale) => switch (locale.languageCode) {
    'fr' => TravelMarket.france,
    'it' => TravelMarket.italy,
    _ => TravelMarket.worldwide,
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
  'cairo': 'CAI',
  'alexandria': 'HBE',
  'sharm_el_sheikh': 'SSH',
  'hurghada': 'HRG',
  'luxor': 'LXR',
  'aswan': 'ASW',
  'dubai': 'DXB',
  'abu_dhabi': 'AUH',
  'sharjah': 'SHJ',
  'riyadh': 'RUH',
  'jeddah': 'JED',
  'dammam': 'DMM',
  'medina': 'MED',
  'doha': 'DOH',
  'kuwait_city': 'KWI',
  'manama': 'BAH',
  'muscat': 'MCT',
  'salalah': 'SLL',
  'istanbul': 'IST',
  'barcelona': 'BCN',
  'madrid': 'MAD',
  'berlin': 'BER',
  'munich': 'MUC',
  'amsterdam': 'AMS',
  'zurich': 'ZRH',
  'vienna': 'VIE',
  'lisbon': 'LIS',
  'new_york': 'JFK',
  'toronto': 'YYZ',
  'tokyo': 'HND',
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
  'cairo': (lat: 30.0444, lon: 31.2357),
  'alexandria': (lat: 31.2001, lon: 29.9187),
  'sharm_el_sheikh': (lat: 27.9158, lon: 34.3299),
  'hurghada': (lat: 27.2579, lon: 33.8116),
  'luxor': (lat: 25.6872, lon: 32.6396),
  'aswan': (lat: 24.0889, lon: 32.8998),
  'dubai': (lat: 25.2048, lon: 55.2708),
  'abu_dhabi': (lat: 24.4539, lon: 54.3773),
  'sharjah': (lat: 25.3463, lon: 55.4209),
  'riyadh': (lat: 24.7136, lon: 46.6753),
  'jeddah': (lat: 21.4858, lon: 39.1925),
  'dammam': (lat: 26.4207, lon: 50.0888),
  'medina': (lat: 24.5247, lon: 39.5692),
  'doha': (lat: 25.2854, lon: 51.5310),
  'kuwait_city': (lat: 29.3759, lon: 47.9774),
  'manama': (lat: 26.2285, lon: 50.5860),
  'muscat': (lat: 23.5880, lon: 58.3829),
  'salalah': (lat: 17.0151, lon: 54.0924),
  'istanbul': (lat: 41.0082, lon: 28.9784),
  'barcelona': (lat: 41.3874, lon: 2.1686),
  'madrid': (lat: 40.4168, lon: -3.7038),
  'berlin': (lat: 52.5200, lon: 13.4050),
  'munich': (lat: 48.1351, lon: 11.5820),
  'amsterdam': (lat: 52.3676, lon: 4.9041),
  'zurich': (lat: 47.3769, lon: 8.5417),
  'vienna': (lat: 48.2082, lon: 16.3738),
  'lisbon': (lat: 38.7223, lon: -9.1393),
  'new_york': (lat: 40.7128, lon: -74.0060),
  'toronto': (lat: 43.6532, lon: -79.3832),
  'tokyo': (lat: 35.6762, lon: 139.6503),
};

const supportedGlobalCurrencies = <String>[
  'USD',
  'EUR',
  'GBP',
  'EGP',
  'AED',
  'SAR',
  'QAR',
  'KWD',
  'BHD',
  'OMR',
  'CHF',
  'TRY',
  'CAD',
  'JPY',
];

String? airportCodeForInput(String input, AppStrings strings) {
  final normalized = _normalize(input);
  if (RegExp(r'^[a-z]{3}$').hasMatch(normalized)) {
    return normalized.toUpperCase();
  }
  final parenMatch = RegExp(r'\(([a-zA-Z]{3})\)').firstMatch(input);
  if (parenMatch != null) {
    return parenMatch.group(1)!.toUpperCase();
  }

  for (final entry in cityAirportCodes.entries) {
    final translatedName = strings.text(entry.key);
    if (_normalize(translatedName) == normalized ||
        entry.key == normalized ||
        entry.key.replaceAll('_', ' ') == normalized) {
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
    'giza': 'SPX',
    'sphinx': 'SPX',
    'sharm': 'SSH',
    'sharm el-sheikh': 'SSH',
    'sharm el sheikh': 'SSH',
    'abu dhabi': 'AUH',
    'sharjah': 'SHJ',
    'kuwait': 'KWI',
    'kuwait city': 'KWI',
    'bahrain': 'BAH',
    'manama': 'BAH',
    'muscat': 'MCT',
    'salalah': 'SLL',
    'dammam': 'DMM',
    'khobar': 'DMM',
    'medina': 'MED',
    'new york': 'JFK',
    'nyc': 'JFK',
    'القاهرة': 'CAI',
    'الاسكندرية': 'HBE',
    'الإسكندرية': 'HBE',
    'شرم الشيخ': 'SSH',
    'الغردقة': 'HRG',
    'الاقصر': 'LXR',
    'الأقصر': 'LXR',
    'اسوان': 'ASW',
    'أسوان': 'ASW',
    'دبي': 'DXB',
    'أبوظبي': 'AUH',
    'ابوظبي': 'AUH',
    'الشارقة': 'SHJ',
    'الرياض': 'RUH',
    'جدة': 'JED',
    'الدمام': 'DMM',
    'المدينة المنورة': 'MED',
    'المدينة': 'MED',
    'الدوحة': 'DOH',
    'الكويت': 'KWI',
    'المنامة': 'BAH',
    'البحرين': 'BAH',
    'مسقط': 'MCT',
    'صلالة': 'SLL',
    'إسطنبول': 'IST',
    'اسطنبول': 'IST',
    'روما': 'FCO',
    'ميلان': 'MXP',
    'ميلانو': 'MXP',
    'باريس': 'CDG',
    'لندن': 'LHR',
    'برشلونة': 'BCN',
    'مدريد': 'MAD',
    'برلين': 'BER',
    'ميونخ': 'MUC',
    'امستردام': 'AMS',
    'زيورخ': 'ZRH',
    'فيينا': 'VIE',
    'نيويورك': 'JFK',
    'تورونتو': 'YYZ',
    'طوكيو': 'HND',
  };
  return aliases[normalized];
}

String _normalize(String value) =>
    value.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');
