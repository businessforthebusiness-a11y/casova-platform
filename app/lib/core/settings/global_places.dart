class GlobalPlaceEntry {
  const GlobalPlaceEntry({
    required this.iata,
    required this.city,
    required this.cityAr,
    required this.countryCode,
    required this.countryEn,
    required this.countryAr,
    required this.flag,
    required this.currency,
    this.isBudgetHub = false,
  });

  final String iata;
  final String city;
  final String cityAr;
  final String countryCode;
  final String countryEn;
  final String countryAr;
  final String flag;
  final String currency;
  final bool isBudgetHub;

  String get citySlug => city.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-');
}

const worldwidePlaces = <GlobalPlaceEntry>[
  // Egypt
  GlobalPlaceEntry(iata: 'CAI', city: 'Cairo', cityAr: 'القاهرة', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', flag: '🇪🇬', currency: 'EGP'),
  GlobalPlaceEntry(iata: 'SPX', city: 'Cairo Sphinx (Giza)', cityAr: 'الجيزة سفنكس', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', flag: '🇪🇬', currency: 'EGP', isBudgetHub: true),
  GlobalPlaceEntry(iata: 'HBE', city: 'Alexandria', cityAr: 'الاسكندرية الإسكندرية', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', flag: '🇪🇬', currency: 'EGP'),
  GlobalPlaceEntry(iata: 'SSH', city: 'Sharm El Sheikh', cityAr: 'شرم الشيخ', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', flag: '🇪🇬', currency: 'EGP'),
  GlobalPlaceEntry(iata: 'HRG', city: 'Hurghada', cityAr: 'الغردقة', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', flag: '🇪🇬', currency: 'EGP'),
  GlobalPlaceEntry(iata: 'LXR', city: 'Luxor', cityAr: 'الاقصر الأقصر', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', flag: '🇪🇬', currency: 'EGP'),
  GlobalPlaceEntry(iata: 'ASW', city: 'Aswan', cityAr: 'اسوان أسوان', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', flag: '🇪🇬', currency: 'EGP'),

  // UAE
  GlobalPlaceEntry(iata: 'DXB', city: 'Dubai', cityAr: 'دبي', countryCode: 'AE', countryEn: 'United Arab Emirates', countryAr: 'الامارات الإمارات', flag: '🇦🇪', currency: 'AED'),
  GlobalPlaceEntry(iata: 'DWC', city: 'Dubai Al Maktoum', cityAr: 'دبي ال مكتوم', countryCode: 'AE', countryEn: 'United Arab Emirates', countryAr: 'الامارات الإمارات', flag: '🇦🇪', currency: 'AED', isBudgetHub: true),
  GlobalPlaceEntry(iata: 'AUH', city: 'Abu Dhabi', cityAr: 'ابوظبي أبوظبي', countryCode: 'AE', countryEn: 'United Arab Emirates', countryAr: 'الامارات الإمارات', flag: '🇦🇪', currency: 'AED'),
  GlobalPlaceEntry(iata: 'SHJ', city: 'Sharjah', cityAr: 'الشارقة', countryCode: 'AE', countryEn: 'United Arab Emirates', countryAr: 'الامارات الإمارات', flag: '🇦🇪', currency: 'AED', isBudgetHub: true),

  // Saudi Arabia
  GlobalPlaceEntry(iata: 'RUH', city: 'Riyadh', cityAr: 'الرياض', countryCode: 'SA', countryEn: 'Saudi Arabia', countryAr: 'السعودية', flag: '🇸🇦', currency: 'SAR'),
  GlobalPlaceEntry(iata: 'JED', city: 'Jeddah', cityAr: 'جدة جده', countryCode: 'SA', countryEn: 'Saudi Arabia', countryAr: 'السعودية', flag: '🇸🇦', currency: 'SAR'),
  GlobalPlaceEntry(iata: 'DMM', city: 'Dammam', cityAr: 'الدمام الخبر', countryCode: 'SA', countryEn: 'Saudi Arabia', countryAr: 'السعودية', flag: '🇸🇦', currency: 'SAR'),
  GlobalPlaceEntry(iata: 'MED', city: 'Medina', cityAr: 'المدينة المنورة', countryCode: 'SA', countryEn: 'Saudi Arabia', countryAr: 'السعودية', flag: '🇸🇦', currency: 'SAR'),
  GlobalPlaceEntry(iata: 'AHB', city: 'Abha', cityAr: 'ابها أبها', countryCode: 'SA', countryEn: 'Saudi Arabia', countryAr: 'السعودية', flag: '🇸🇦', currency: 'SAR'),

  // GCC & Middle East
  GlobalPlaceEntry(iata: 'DOH', city: 'Doha', cityAr: 'الدوحة', countryCode: 'QA', countryEn: 'Qatar', countryAr: 'قطر', flag: '🇶🇦', currency: 'QAR'),
  GlobalPlaceEntry(iata: 'KWI', city: 'Kuwait City', cityAr: 'الكويت', countryCode: 'KW', countryEn: 'Kuwait', countryAr: 'الكويت', flag: '🇰🇼', currency: 'KWD'),
  GlobalPlaceEntry(iata: 'BAH', city: 'Manama', cityAr: 'المنامة', countryCode: 'BH', countryEn: 'Bahrain', countryAr: 'البحرين', flag: '🇧🇭', currency: 'BHD'),
  GlobalPlaceEntry(iata: 'MCT', city: 'Muscat', cityAr: 'مسقط', countryCode: 'OM', countryEn: 'Oman', countryAr: 'عمان سلطنة عمان', flag: '🇴🇲', currency: 'OMR'),
  GlobalPlaceEntry(iata: 'SLL', city: 'Salalah', cityAr: 'صلالة', countryCode: 'OM', countryEn: 'Oman', countryAr: 'عمان سلطنة عمان', flag: '🇴🇲', currency: 'OMR'),
  GlobalPlaceEntry(iata: 'AMM', city: 'Amman', cityAr: 'عمان', countryCode: 'JO', countryEn: 'Jordan', countryAr: 'الاردن الأردن', flag: '🇯🇴', currency: 'JOD'),
  GlobalPlaceEntry(iata: 'BEY', city: 'Beirut', cityAr: 'بيروت', countryCode: 'LB', countryEn: 'Lebanon', countryAr: 'لبنان', flag: '🇱🇧', currency: 'USD'),
  GlobalPlaceEntry(iata: 'BGW', city: 'Baghdad', cityAr: 'بغداد', countryCode: 'IQ', countryEn: 'Iraq', countryAr: 'العراق', flag: '🇮🇶', currency: 'IQD'),
  GlobalPlaceEntry(iata: 'EBL', city: 'Erbil', cityAr: 'اربيل أربيل', countryCode: 'IQ', countryEn: 'Iraq', countryAr: 'العراق', flag: '🇮🇶', currency: 'IQD'),
  GlobalPlaceEntry(iata: 'CMN', city: 'Casablanca', cityAr: 'الدار البيضاء كازابلانكا', countryCode: 'MA', countryEn: 'Morocco', countryAr: 'المغرب', flag: '🇲🇦', currency: 'MAD'),
  GlobalPlaceEntry(iata: 'RAK', city: 'Marrakech', cityAr: 'مراكش', countryCode: 'MA', countryEn: 'Morocco', countryAr: 'المغرب', flag: '🇲🇦', currency: 'MAD', isBudgetHub: true),
  GlobalPlaceEntry(iata: 'TUN', city: 'Tunis', cityAr: 'تونس', countryCode: 'TN', countryEn: 'Tunisia', countryAr: 'تونس', flag: '🇹🇳', currency: 'TND'),
  GlobalPlaceEntry(iata: 'ALG', city: 'Algiers', cityAr: 'الجزائر', countryCode: 'DZ', countryEn: 'Algeria', countryAr: 'الجزائر', flag: '🇩🇿', currency: 'DZD'),

  // Turkey, Greece, Cyprus, Georgia
  GlobalPlaceEntry(iata: 'IST', city: 'Istanbul', cityAr: 'اسطنبول إسطنبول', countryCode: 'TR', countryEn: 'Turkey', countryAr: 'تركيا', flag: '🇹🇷', currency: 'TRY'),
  GlobalPlaceEntry(iata: 'SAW', city: 'Istanbul Sabiha', cityAr: 'اسطنبول صبيحة', countryCode: 'TR', countryEn: 'Turkey', countryAr: 'تركيا', flag: '🇹🇷', currency: 'TRY', isBudgetHub: true),
  GlobalPlaceEntry(iata: 'AYT', city: 'Antalya', cityAr: 'انطاليا أنطاليا', countryCode: 'TR', countryEn: 'Turkey', countryAr: 'تركيا', flag: '🇹🇷', currency: 'TRY'),
  GlobalPlaceEntry(iata: 'ESB', city: 'Ankara', cityAr: 'انقرة أنقرة', countryCode: 'TR', countryEn: 'Turkey', countryAr: 'تركيا', flag: '🇹🇷', currency: 'TRY'),
  GlobalPlaceEntry(iata: 'ATH', city: 'Athens', cityAr: 'اثينا أثينا', countryCode: 'GR', countryEn: 'Greece', countryAr: 'اليونان', flag: '🇬🇷', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'LCA', city: 'Larnaca', cityAr: 'لارنكا', countryCode: 'CY', countryEn: 'Cyprus', countryAr: 'قبرص', flag: '🇨🇾', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'TBS', city: 'Tbilisi', cityAr: 'تبليسي', countryCode: 'GE', countryEn: 'Georgia', countryAr: 'جورجيا', flag: '🇬🇪', currency: 'GEL'),
  GlobalPlaceEntry(iata: 'GYD', city: 'Baku', cityAr: 'باكو', countryCode: 'AZ', countryEn: 'Azerbaijan', countryAr: 'اذربيجان أذربيجان', flag: '🇦🇿', currency: 'AZN'),

  // Europe & UK
  GlobalPlaceEntry(iata: 'LHR', city: 'London Heathrow', cityAr: 'لندن', countryCode: 'GB', countryEn: 'United Kingdom', countryAr: 'بريطانيا انجلترا المملكة المتحدة', flag: '🇬🇧', currency: 'GBP'),
  GlobalPlaceEntry(iata: 'STN', city: 'London Stansted', cityAr: 'لندن ستانستد', countryCode: 'GB', countryEn: 'United Kingdom', countryAr: 'بريطانيا انجلترا', flag: '🇬🇧', currency: 'GBP', isBudgetHub: true),
  GlobalPlaceEntry(iata: 'MAN', city: 'Manchester', cityAr: 'مانشستر', countryCode: 'GB', countryEn: 'United Kingdom', countryAr: 'بريطانيا', flag: '🇬🇧', currency: 'GBP'),
  GlobalPlaceEntry(iata: 'EDI', city: 'Edinburgh', cityAr: 'ادنبرة', countryCode: 'GB', countryEn: 'United Kingdom', countryAr: 'بريطانيا اسكتلندا', flag: '🇬🇧', currency: 'GBP'),
  GlobalPlaceEntry(iata: 'CDG', city: 'Paris', cityAr: 'باريس', countryCode: 'FR', countryEn: 'France', countryAr: 'فرنسا', flag: '🇫🇷', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'BVA', city: 'Paris Beauvais', cityAr: 'باريس بوفيه', countryCode: 'FR', countryEn: 'France', countryAr: 'فرنسا', flag: '🇫🇷', currency: 'EUR', isBudgetHub: true),
  GlobalPlaceEntry(iata: 'LYS', city: 'Lyon', cityAr: 'ليون', countryCode: 'FR', countryEn: 'France', countryAr: 'فرنسا', flag: '🇫🇷', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'NCE', city: 'Nice', cityAr: 'نيس', countryCode: 'FR', countryEn: 'France', countryAr: 'فرنسا', flag: '🇫🇷', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'FCO', city: 'Rome', cityAr: 'روما', countryCode: 'IT', countryEn: 'Italy', countryAr: 'ايطاليا إيطاليا', flag: '🇮🇹', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'CIA', city: 'Rome Ciampino', cityAr: 'روما شامبينو', countryCode: 'IT', countryEn: 'Italy', countryAr: 'ايطاليا إيطاليا', flag: '🇮🇹', currency: 'EUR', isBudgetHub: true),
  GlobalPlaceEntry(iata: 'MXP', city: 'Milan', cityAr: 'ميلان ميلانو', countryCode: 'IT', countryEn: 'Italy', countryAr: 'ايطاليا إيطاليا', flag: '🇮🇹', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'BGY', city: 'Milan Bergamo', cityAr: 'ميلان بيرغامو', countryCode: 'IT', countryEn: 'Italy', countryAr: 'ايطاليا إيطاليا', flag: '🇮🇹', currency: 'EUR', isBudgetHub: true),
  GlobalPlaceEntry(iata: 'FRA', city: 'Frankfurt', cityAr: 'فرانكفورت', countryCode: 'DE', countryEn: 'Germany', countryAr: 'المانيا ألمانيا', flag: '🇩🇪', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'MUC', city: 'Munich', cityAr: 'ميونخ', countryCode: 'DE', countryEn: 'Germany', countryAr: 'المانيا ألمانيا', flag: '🇩🇪', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'BER', city: 'Berlin', cityAr: 'برلين', countryCode: 'DE', countryEn: 'Germany', countryAr: 'المانيا ألمانيا', flag: '🇩🇪', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'BCN', city: 'Barcelona', cityAr: 'برشلونة', countryCode: 'ES', countryEn: 'Spain', countryAr: 'اسبانيا إسبانيا', flag: '🇪🇸', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'MAD', city: 'Madrid', cityAr: 'مدريد', countryCode: 'ES', countryEn: 'Spain', countryAr: 'اسبانيا إسبانيا', flag: '🇪🇸', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'AMS', city: 'Amsterdam', cityAr: 'امستردام أمستردام', countryCode: 'NL', countryEn: 'Netherlands', countryAr: 'هولندا', flag: '🇳🇱', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'BRU', city: 'Brussels', cityAr: 'بروكسل', countryCode: 'BE', countryEn: 'Belgium', countryAr: 'بلجيكا', flag: '🇧🇪', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'ZRH', city: 'Zurich', cityAr: 'زيورخ', countryCode: 'CH', countryEn: 'Switzerland', countryAr: 'سويسرا', flag: '🇨🇭', currency: 'CHF'),
  GlobalPlaceEntry(iata: 'VIE', city: 'Vienna', cityAr: 'فيينا', countryCode: 'AT', countryEn: 'Austria', countryAr: 'النمسا', flag: '🇦🇹', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'LIS', city: 'Lisbon', cityAr: 'لشبونة', countryCode: 'PT', countryEn: 'Portugal', countryAr: 'البرتغال', flag: '🇵🇹', currency: 'EUR'),
  GlobalPlaceEntry(iata: 'PRG', city: 'Prague', cityAr: 'براغ', countryCode: 'CZ', countryEn: 'Czechia', countryAr: 'التشيك', flag: '🇨🇿', currency: 'CZK'),
  GlobalPlaceEntry(iata: 'BUD', city: 'Budapest', cityAr: 'بودابست', countryCode: 'HU', countryEn: 'Hungary', countryAr: 'المجر هنغاريا', flag: '🇭🇺', currency: 'HUF'),
  GlobalPlaceEntry(iata: 'WAW', city: 'Warsaw', cityAr: 'وارسو', countryCode: 'PL', countryEn: 'Poland', countryAr: 'بولندا', flag: '🇵🇱', currency: 'PLN'),

  // Asia & Americas & Africa
  GlobalPlaceEntry(iata: 'BKK', city: 'Bangkok', cityAr: 'بانكوك', countryCode: 'TH', countryEn: 'Thailand', countryAr: 'تايلاند', flag: '🇹🇭', currency: 'THB'),
  GlobalPlaceEntry(iata: 'HKT', city: 'Phuket', cityAr: 'بوكيت فوكيت', countryCode: 'TH', countryEn: 'Thailand', countryAr: 'تايلاند', flag: '🇹🇭', currency: 'THB'),
  GlobalPlaceEntry(iata: 'KUL', city: 'Kuala Lumpur', cityAr: 'كوالالمبور', countryCode: 'MY', countryEn: 'Malaysia', countryAr: 'ماليزيا', flag: '🇲🇾', currency: 'MYR'),
  GlobalPlaceEntry(iata: 'DPS', city: 'Bali Denpasar', cityAr: 'بالي', countryCode: 'ID', countryEn: 'Indonesia', countryAr: 'اندونيسيا بالي', flag: '🇮🇩', currency: 'IDR'),
  GlobalPlaceEntry(iata: 'SIN', city: 'Singapore', cityAr: 'سنغافورة', countryCode: 'SG', countryEn: 'Singapore', countryAr: 'سنغافورة', flag: '🇸🇬', currency: 'SGD'),
  GlobalPlaceEntry(iata: 'MLE', city: 'Male', cityAr: 'المالديف مالي', countryCode: 'MV', countryEn: 'Maldives', countryAr: 'المالديف مالديف', flag: '🇲🇻', currency: 'USD'),
  GlobalPlaceEntry(iata: 'DEL', city: 'New Delhi', cityAr: 'دلهي نيودلهي', countryCode: 'IN', countryEn: 'India', countryAr: 'الهند', flag: '🇮🇳', currency: 'INR'),
  GlobalPlaceEntry(iata: 'BOM', city: 'Mumbai', cityAr: 'مومباي بومباي', countryCode: 'IN', countryEn: 'India', countryAr: 'الهند', flag: '🇮🇳', currency: 'INR'),
  GlobalPlaceEntry(iata: 'HND', city: 'Tokyo Haneda', cityAr: 'طوكيو', countryCode: 'JP', countryEn: 'Japan', countryAr: 'اليابان', flag: '🇯🇵', currency: 'JPY'),
  GlobalPlaceEntry(iata: 'NRT', city: 'Tokyo Narita', cityAr: 'طوكيو ناريتا', countryCode: 'JP', countryEn: 'Japan', countryAr: 'اليابان', flag: '🇯🇵', currency: 'JPY', isBudgetHub: true),
  GlobalPlaceEntry(iata: 'ICN', city: 'Seoul', cityAr: 'سيول سول', countryCode: 'KR', countryEn: 'South Korea', countryAr: 'كوريا', flag: '🇰🇷', currency: 'KRW'),
  GlobalPlaceEntry(iata: 'PEK', city: 'Beijing', cityAr: 'بكين', countryCode: 'CN', countryEn: 'China', countryAr: 'الصين', flag: '🇨🇳', currency: 'CNY'),
  GlobalPlaceEntry(iata: 'JFK', city: 'New York JFK', cityAr: 'نيويورك', countryCode: 'US', countryEn: 'United States', countryAr: 'امريكا أمريكا الولايات المتحدة', flag: '🇺🇸', currency: 'USD'),
  GlobalPlaceEntry(iata: 'LAX', city: 'Los Angeles', cityAr: 'لوس انجلوس', countryCode: 'US', countryEn: 'United States', countryAr: 'امريكا أمريكا الولايات المتحدة', flag: '🇺🇸', currency: 'USD'),
  GlobalPlaceEntry(iata: 'MIA', city: 'Miami', cityAr: 'ميامي', countryCode: 'US', countryEn: 'United States', countryAr: 'امريكا أمريكا', flag: '🇺🇸', currency: 'USD'),
  GlobalPlaceEntry(iata: 'YYZ', city: 'Toronto', cityAr: 'تورونتو', countryCode: 'CA', countryEn: 'Canada', countryAr: 'كندا', flag: '🇨🇦', currency: 'CAD'),
  GlobalPlaceEntry(iata: 'GRU', city: 'Sao Paulo', cityAr: 'ساو باولو', countryCode: 'BR', countryEn: 'Brazil', countryAr: 'البرازيل', flag: '🇧🇷', currency: 'BRL'),
  GlobalPlaceEntry(iata: 'JNB', city: 'Johannesburg', cityAr: 'جوهانسبرج', countryCode: 'ZA', countryEn: 'South Africa', countryAr: 'جنوب افريقيا', flag: '🇿🇦', currency: 'ZAR'),
  GlobalPlaceEntry(iata: 'ADD', city: 'Addis Ababa', cityAr: 'اديس ابابا', countryCode: 'ET', countryEn: 'Ethiopia', countryAr: 'اثيوبيا إثيوبيا', flag: '🇪🇹', currency: 'ETB'),
  GlobalPlaceEntry(iata: 'SYD', city: 'Sydney', cityAr: 'سيدني', countryCode: 'AU', countryEn: 'Australia', countryAr: 'استراليا أستراليا', flag: '🇦🇺', currency: 'AUD'),
];

const quickCountryFilters = <({String code, String label, String flag})>[
  (code: 'ALL', label: 'All World', flag: '🌍'),
  (code: 'EG', label: 'Egypt', flag: '🇪🇬'),
  (code: 'AE', label: 'UAE', flag: '🇦🇪'),
  (code: 'SA', label: 'Saudi', flag: '🇸🇦'),
  (code: 'QA', label: 'Qatar', flag: '🇶🇦'),
  (code: 'KW', label: 'Kuwait', flag: '🇰🇼'),
  (code: 'TR', label: 'Turkey', flag: '🇹🇷'),
  (code: 'GB', label: 'UK', flag: '🇬🇧'),
  (code: 'FR', label: 'France', flag: '🇫🇷'),
  (code: 'IT', label: 'Italy', flag: '🇮🇹'),
  (code: 'DE', label: 'Germany', flag: '🇩🇪'),
  (code: 'US', label: 'USA', flag: '🇺🇸'),
  (code: 'TH', label: 'Thailand', flag: '🇹🇭'),
  (code: 'JP', label: 'Japan', flag: '🇯🇵'),
];

List<GlobalPlaceEntry> searchGlobalPlaces(
  String query, {
  String countryFilter = 'ALL',
}) {
  final raw = query.trim();
  final q = raw.toLowerCase();
  return worldwidePlaces
      .where((p) {
        if (countryFilter != 'ALL' && p.countryCode != countryFilter) {
          return false;
        }
        if (q.isEmpty) return true;
        return p.iata.toLowerCase().contains(q) ||
            p.city.toLowerCase().contains(q) ||
            p.cityAr.contains(raw) ||
            p.countryEn.toLowerCase().contains(q) ||
            p.countryAr.contains(raw) ||
            p.countryCode.toLowerCase() == q;
      })
      .toList(growable: false);
}

GlobalPlaceEntry? findPlaceByCodeOrCity(String raw) {
  final trimmed = raw.trim();
  if (trimmed.isEmpty) return null;
  final paren = RegExp(r'\(([a-zA-Z]{3})\)').firstMatch(trimmed);
  final iata = (paren?.group(1) ?? trimmed).toUpperCase();
  for (final p in worldwidePlaces) {
    if (p.iata == iata) return p;
  }
  final lower = trimmed.toLowerCase();
  for (final p in worldwidePlaces) {
    if (p.city.toLowerCase() == lower ||
        p.citySlug == lower ||
        p.cityAr.split(' ').contains(trimmed)) {
      return p;
    }
  }
  return null;
}
