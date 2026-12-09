import { AIRPORT_DIRECTORY, haversineKm, type AirportDescriptor } from './market-catalog.js';

export interface GlobalAirportEntry {
  readonly iata: string;
  readonly city: string;
  readonly cityAr?: string;
  readonly countryCode: string;
  readonly countryEn: string;
  readonly countryAr: string;
  readonly currency: string;
  readonly lat: number;
  readonly lon: number;
  readonly budgetHub?: boolean;
  readonly nearbyAirports?: readonly string[];
  readonly carriers: readonly string[];
}

export const WORLDWIDE_AIRPORTS: readonly GlobalAirportEntry[] = [
  // Egypt (EG)
  { iata: 'CAI', city: 'Cairo', cityAr: 'القاهرة', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', currency: 'EGP', lat: 30.1219, lon: 31.4056, nearbyAirports: ['CAI', 'SPX'], carriers: ['EgyptAir', 'Nile Air', 'Air Cairo'] },
  { iata: 'SPX', city: 'Giza / Cairo Sphinx', cityAr: 'الجيزة سفنكس', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', currency: 'EGP', lat: 30.1097, lon: 30.8947, budgetHub: true, nearbyAirports: ['CAI', 'SPX'], carriers: ['Wizz Air', 'easyJet', 'Air Cairo'] },
  { iata: 'HBE', city: 'Alexandria', cityAr: 'الاسكندرية الإسكندرية', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', currency: 'EGP', lat: 30.9177, lon: 29.6964, nearbyAirports: ['HBE', 'CAI'], carriers: ['EgyptAir', 'Air Arabia', 'Flynas'] },
  { iata: 'SSH', city: 'Sharm El Sheikh', cityAr: 'شرم الشيخ', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', currency: 'EGP', lat: 27.9773, lon: 34.395, carriers: ['EgyptAir', 'Air Cairo', 'easyJet', 'Wizz Air'] },
  { iata: 'HRG', city: 'Hurghada', cityAr: 'الغردقة', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', currency: 'EGP', lat: 27.1783, lon: 33.7994, carriers: ['EgyptAir', 'Air Cairo', 'easyJet'] },
  { iata: 'LXR', city: 'Luxor', cityAr: 'الاقصر الأقصر', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', currency: 'EGP', lat: 25.671, lon: 32.7066, carriers: ['EgyptAir', 'Nile Air'] },
  { iata: 'ASW', city: 'Aswan', cityAr: 'اسوان أسوان', countryCode: 'EG', countryEn: 'Egypt', countryAr: 'مصر', currency: 'EGP', lat: 23.9644, lon: 32.82, carriers: ['EgyptAir'] },

  // UAE (AE)
  { iata: 'DXB', city: 'Dubai', cityAr: 'دبي', countryCode: 'AE', countryEn: 'United Arab Emirates', countryAr: 'الامارات الإمارات', currency: 'AED', lat: 25.2532, lon: 55.3657, nearbyAirports: ['DXB', 'DWC', 'SHJ'], carriers: ['Emirates', 'flydubai'] },
  { iata: 'DWC', city: 'Dubai Al Maktoum', cityAr: 'دبي ال مكتوم', countryCode: 'AE', countryEn: 'United Arab Emirates', countryAr: 'الامارات الإمارات', currency: 'AED', lat: 24.8964, lon: 55.1614, budgetHub: true, nearbyAirports: ['DXB', 'DWC', 'SHJ'], carriers: ['flydubai', 'Wizz Air'] },
  { iata: 'AUH', city: 'Abu Dhabi', cityAr: 'ابوظبي أبوظبي', countryCode: 'AE', countryEn: 'United Arab Emirates', countryAr: 'الامارات الإمارات', currency: 'AED', lat: 24.433, lon: 54.6511, nearbyAirports: ['AUH', 'DXB', 'SHJ'], carriers: ['Etihad Airways', 'Air Arabia Abu Dhabi'] },
  { iata: 'SHJ', city: 'Sharjah', cityAr: 'الشارقة', countryCode: 'AE', countryEn: 'United Arab Emirates', countryAr: 'الامارات الإمارات', currency: 'AED', lat: 25.3286, lon: 55.5172, budgetHub: true, nearbyAirports: ['SHJ', 'DXB', 'DWC'], carriers: ['Air Arabia'] },
  { iata: 'RKT', city: 'Ras Al Khaimah', cityAr: 'راس الخيمة', countryCode: 'AE', countryEn: 'United Arab Emirates', countryAr: 'الامارات الإمارات', currency: 'AED', lat: 25.6135, lon: 55.9388, carriers: ['Air Arabia'] },

  // Saudi Arabia (SA)
  { iata: 'RUH', city: 'Riyadh', cityAr: 'الرياض', countryCode: 'SA', countryEn: 'Saudi Arabia', countryAr: 'السعودية', currency: 'SAR', lat: 24.9576, lon: 46.6988, carriers: ['Saudia', 'flynas', 'flyadeal'] },
  { iata: 'JED', city: 'Jeddah', cityAr: 'جدة جده', countryCode: 'SA', countryEn: 'Saudi Arabia', countryAr: 'السعودية', currency: 'SAR', lat: 21.6796, lon: 39.1565, carriers: ['Saudia', 'flynas', 'flyadeal'] },
  { iata: 'DMM', city: 'Dammam', cityAr: 'الدمام الخبر', countryCode: 'SA', countryEn: 'Saudi Arabia', countryAr: 'السعودية', currency: 'SAR', lat: 26.4712, lon: 49.7979, nearbyAirports: ['DMM', 'BAH'], carriers: ['Saudia', 'flynas', 'flyadeal'] },
  { iata: 'MED', city: 'Medina', cityAr: 'المدينة المنورة', countryCode: 'SA', countryEn: 'Saudi Arabia', countryAr: 'السعودية', currency: 'SAR', lat: 24.5534, lon: 39.7051, carriers: ['Saudia', 'flynas', 'flyadeal'] },
  { iata: 'AHB', city: 'Abha', cityAr: 'ابها أبها', countryCode: 'SA', countryEn: 'Saudi Arabia', countryAr: 'السعودية', currency: 'SAR', lat: 18.2404, lon: 42.6566, carriers: ['Saudia', 'flynas', 'flyadeal'] },
  { iata: 'TUU', city: 'Tabuk', cityAr: 'تبوك', countryCode: 'SA', countryEn: 'Saudi Arabia', countryAr: 'السعودية', currency: 'SAR', lat: 28.3654, lon: 36.6189, carriers: ['Saudia', 'flynas'] },

  // Qatar, Kuwait, Bahrain, Oman, Jordan, Lebanon, Iraq, Syria, Palestine, Morocco, Tunisia, Algeria
  { iata: 'DOH', city: 'Doha', cityAr: 'الدوحة', countryCode: 'QA', countryEn: 'Qatar', countryAr: 'قطر', currency: 'QAR', lat: 25.2731, lon: 51.6081, carriers: ['Qatar Airways'] },
  { iata: 'KWI', city: 'Kuwait City', cityAr: 'الكويت', countryCode: 'KW', countryEn: 'Kuwait', countryAr: 'الكويت', currency: 'KWD', lat: 29.2266, lon: 47.9689, carriers: ['Kuwait Airways', 'Jazeera Airways'] },
  { iata: 'BAH', city: 'Manama', cityAr: 'المنامة البحرين', countryCode: 'BH', countryEn: 'Bahrain', countryAr: 'البحرين', currency: 'BHD', lat: 26.2708, lon: 50.6336, nearbyAirports: ['BAH', 'DMM'], carriers: ['Gulf Air'] },
  { iata: 'MCT', city: 'Muscat', cityAr: 'مسقط', countryCode: 'OM', countryEn: 'Oman', countryAr: 'عمان سلطنة عمان', currency: 'OMR', lat: 23.5933, lon: 58.2844, carriers: ['Oman Air', 'SalamAir'] },
  { iata: 'SLL', city: 'Salalah', cityAr: 'صلالة', countryCode: 'OM', countryEn: 'Oman', countryAr: 'عمان سلطنة عمان', currency: 'OMR', lat: 17.0387, lon: 54.0913, carriers: ['Oman Air', 'SalamAir'] },
  { iata: 'AMM', city: 'Amman', cityAr: 'عمان', countryCode: 'JO', countryEn: 'Jordan', countryAr: 'الاردن الأردن', currency: 'JOD', lat: 31.7226, lon: 35.9932, carriers: ['Royal Jordanian', 'Jordan Aviation'] },
  { iata: 'AQJ', city: 'Aqaba', cityAr: 'العقبة', countryCode: 'JO', countryEn: 'Jordan', countryAr: 'الاردن الأردن', currency: 'JOD', lat: 29.6116, lon: 35.0181, carriers: ['Royal Jordanian', 'Ryanair'] },
  { iata: 'BEY', city: 'Beirut', cityAr: 'بيروت', countryCode: 'LB', countryEn: 'Lebanon', countryAr: 'لبنان', currency: 'USD', lat: 33.8209, lon: 35.4884, carriers: ['MEA'] },
  { iata: 'BGW', city: 'Baghdad', cityAr: 'بغداد', countryCode: 'IQ', countryEn: 'Iraq', countryAr: 'العراق', currency: 'IQD', lat: 33.2625, lon: 44.2346, carriers: ['Iraqi Airways'] },
  { iata: 'EBL', city: 'Erbil', cityAr: 'اربيل أربيل', countryCode: 'IQ', countryEn: 'Iraq', countryAr: 'العراق', currency: 'IQD', lat: 36.2376, lon: 43.9632, carriers: ['Iraqi Airways', 'Turkish Airlines'] },
  { iata: 'CMN', city: 'Casablanca', cityAr: 'الدار البيضاء كازابلانكا', countryCode: 'MA', countryEn: 'Morocco', countryAr: 'المغرب', currency: 'MAD', lat: 33.3675, lon: -7.5898, carriers: ['Royal Air Maroc', 'Air Arabia Maroc'] },
  { iata: 'RAK', city: 'Marrakech', cityAr: 'مراكش', countryCode: 'MA', countryEn: 'Morocco', countryAr: 'المغرب', currency: 'MAD', lat: 31.6069, lon: -8.0363, budgetHub: true, carriers: ['Ryanair', 'easyJet', 'Royal Air Maroc'] },
  { iata: 'TUN', city: 'Tunis', cityAr: 'تونس', countryCode: 'TN', countryEn: 'Tunisia', countryAr: 'تونس', currency: 'TND', lat: 36.851, lon: 10.2272, carriers: ['Tunisair', 'Nouvelair'] },
  { iata: 'ALG', city: 'Algiers', cityAr: 'الجزائر', countryCode: 'DZ', countryEn: 'Algeria', countryAr: 'الجزائر', currency: 'DZD', lat: 36.691, lon: 3.2154, carriers: ['Air Algérie'] },

  // Turkey, Cyprus, Greece, Georgia, Azerbaijan
  { iata: 'IST', city: 'Istanbul', cityAr: 'اسطنبول إسطنبول', countryCode: 'TR', countryEn: 'Turkey', countryAr: 'تركيا', currency: 'TRY', lat: 41.2753, lon: 28.7519, nearbyAirports: ['IST', 'SAW'], carriers: ['Turkish Airlines'] },
  { iata: 'SAW', city: 'Istanbul Sabiha', cityAr: 'اسطنبول صبيحة', countryCode: 'TR', countryEn: 'Turkey', countryAr: 'تركيا', currency: 'TRY', lat: 40.8986, lon: 29.3092, budgetHub: true, nearbyAirports: ['IST', 'SAW'], carriers: ['Pegasus Airlines', 'AJet'] },
  { iata: 'AYT', city: 'Antalya', cityAr: 'انطاليا أنطاليا', countryCode: 'TR', countryEn: 'Turkey', countryAr: 'تركيا', currency: 'TRY', lat: 36.8987, lon: 30.8005, carriers: ['SunExpress', 'Pegasus Airlines', 'Turkish Airlines'] },
  { iata: 'ESB', city: 'Ankara', cityAr: 'انقرة أنقرة', countryCode: 'TR', countryEn: 'Turkey', countryAr: 'تركيا', currency: 'TRY', lat: 40.1281, lon: 32.9951, carriers: ['Turkish Airlines', 'AJet'] },
  { iata: 'BJV', city: 'Bodrum', cityAr: 'بودروم', countryCode: 'TR', countryEn: 'Turkey', countryAr: 'تركيا', currency: 'TRY', lat: 37.2506, lon: 27.6643, carriers: ['Turkish Airlines', 'Pegasus Airlines'] },
  { iata: 'ATH', city: 'Athens', cityAr: 'اثينا أثينا', countryCode: 'GR', countryEn: 'Greece', countryAr: 'اليونان', currency: 'EUR', lat: 37.9364, lon: 23.9445, carriers: ['Aegean Airlines', 'Sky Express', 'Ryanair'] },
  { iata: 'LCA', city: 'Larnaca', cityAr: 'لارنكا قبرص', countryCode: 'CY', countryEn: 'Cyprus', countryAr: 'قبرص', currency: 'EUR', lat: 34.8751, lon: 33.6249, carriers: ['Wizz Air', 'Cyprus Airways'] },
  { iata: 'TBS', city: 'Tbilisi', cityAr: 'تبليسي جورجيا', countryCode: 'GE', countryEn: 'Georgia', countryAr: 'جورجيا', currency: 'GEL', lat: 41.6692, lon: 44.9547, carriers: ['Georgian Airways', 'Wizz Air'] },
  { iata: 'GYD', city: 'Baku', cityAr: 'باكو اذربيجان', countryCode: 'AZ', countryEn: 'Azerbaijan', countryAr: 'اذربيجان أذربيجان', currency: 'AZN', lat: 40.4675, lon: 50.0467, carriers: ['AZAL Azerbaijan Airlines'] },

  // Europe & UK
  { iata: 'LHR', city: 'London Heathrow', cityAr: 'لندن', countryCode: 'GB', countryEn: 'United Kingdom', countryAr: 'بريطانيا انجلترا المملكة المتحدة', currency: 'GBP', lat: 51.47, lon: -0.4543, nearbyAirports: ['LHR', 'LGW', 'STN', 'LTN'], carriers: ['British Airways', 'Virgin Atlantic'] },
  { iata: 'LGW', city: 'London Gatwick', cityAr: 'لندن جاتويك', countryCode: 'GB', countryEn: 'United Kingdom', countryAr: 'بريطانيا انجلترا', currency: 'GBP', lat: 51.1537, lon: -0.1821, nearbyAirports: ['LHR', 'LGW', 'STN', 'LTN'], carriers: ['easyJet', 'British Airways', 'Wizz Air'] },
  { iata: 'STN', city: 'London Stansted', cityAr: 'لندن ستانستد', countryCode: 'GB', countryEn: 'United Kingdom', countryAr: 'بريطانيا', currency: 'GBP', lat: 51.886, lon: 0.2389, budgetHub: true, nearbyAirports: ['LHR', 'LGW', 'STN', 'LTN'], carriers: ['Ryanair', 'Jet2'] },
  { iata: 'MAN', city: 'Manchester', cityAr: 'مانشستر', countryCode: 'GB', countryEn: 'United Kingdom', countryAr: 'بريطانيا', currency: 'GBP', lat: 53.3588, lon: -2.2727, carriers: ['Ryanair', 'easyJet', 'British Airways'] },
  { iata: 'EDI', city: 'Edinburgh', cityAr: 'ادنبرة', countryCode: 'GB', countryEn: 'United Kingdom', countryAr: 'بريطانيا اسكتلندا', currency: 'GBP', lat: 55.9508, lon: -3.3615, carriers: ['easyJet', 'British Airways'] },
  { iata: 'CDG', city: 'Paris Charles de Gaulle', cityAr: 'باريس', countryCode: 'FR', countryEn: 'France', countryAr: 'فرنسا', currency: 'EUR', lat: 49.0097, lon: 2.5479, nearbyAirports: ['CDG', 'ORY', 'BVA'], carriers: ['Air France', 'easyJet'] },
  { iata: 'ORY', city: 'Paris Orly', cityAr: 'باريس اورلي', countryCode: 'FR', countryEn: 'France', countryAr: 'فرنسا', currency: 'EUR', lat: 48.7262, lon: 2.3652, nearbyAirports: ['CDG', 'ORY', 'BVA'], carriers: ['Transavia France', 'Air France'] },
  { iata: 'BVA', city: 'Paris Beauvais', cityAr: 'باريس بوفيه', countryCode: 'FR', countryEn: 'France', countryAr: 'فرنسا', currency: 'EUR', lat: 49.4544, lon: 2.1128, budgetHub: true, nearbyAirports: ['CDG', 'ORY', 'BVA'], carriers: ['Ryanair', 'Wizz Air'] },
  { iata: 'LYS', city: 'Lyon', cityAr: 'ليون', countryCode: 'FR', countryEn: 'France', countryAr: 'فرنسا', currency: 'EUR', lat: 45.7256, lon: 5.0811, carriers: ['Air France', 'easyJet'] },
  { iata: 'NCE', city: 'Nice', cityAr: 'نيس', countryCode: 'FR', countryEn: 'France', countryAr: 'فرنسا', currency: 'EUR', lat: 43.6584, lon: 7.2159, carriers: ['easyJet', 'Air France'] },
  { iata: 'MRS', city: 'Marseille', cityAr: 'مارسيليا', countryCode: 'FR', countryEn: 'France', countryAr: 'فرنسا', currency: 'EUR', lat: 43.4393, lon: 5.2214, carriers: ['Ryanair', 'Air France'] },
  { iata: 'FCO', city: 'Rome Fiumicino', cityAr: 'روما', countryCode: 'IT', countryEn: 'Italy', countryAr: 'ايطاليا إيطاليا', currency: 'EUR', lat: 41.8003, lon: 12.2389, nearbyAirports: ['FCO', 'CIA'], carriers: ['ITA Airways'] },
  { iata: 'CIA', city: 'Rome Ciampino', cityAr: 'روما شامبينو', countryCode: 'IT', countryEn: 'Italy', countryAr: 'ايطاليا إيطاليا', currency: 'EUR', lat: 41.7994, lon: 12.5949, budgetHub: true, nearbyAirports: ['FCO', 'CIA'], carriers: ['Ryanair', 'Wizz Air'] },
  { iata: 'MXP', city: 'Milan Malpensa', cityAr: 'ميلان ميلانو', countryCode: 'IT', countryEn: 'Italy', countryAr: 'ايطاليا إيطاليا', currency: 'EUR', lat: 45.63, lon: 8.7231, nearbyAirports: ['MXP', 'LIN', 'BGY'], carriers: ['ITA Airways', 'easyJet'] },
  { iata: 'BGY', city: 'Milan Bergamo', cityAr: 'ميلان بيرغامو', countryCode: 'IT', countryEn: 'Italy', countryAr: 'ايطاليا إيطاليا', currency: 'EUR', lat: 45.6739, lon: 9.7042, budgetHub: true, nearbyAirports: ['MXP', 'LIN', 'BGY'], carriers: ['Ryanair', 'Wizz Air'] },
  { iata: 'VCE', city: 'Venice', cityAr: 'فينيسيا البندقية', countryCode: 'IT', countryEn: 'Italy', countryAr: 'ايطاليا إيطاليا', currency: 'EUR', lat: 45.5053, lon: 12.3519, carriers: ['ITA Airways', 'Volotea'] },
  { iata: 'NAP', city: 'Naples', cityAr: 'نابولي', countryCode: 'IT', countryEn: 'Italy', countryAr: 'ايطاليا إيطاليا', currency: 'EUR', lat: 40.886, lon: 14.2908, carriers: ['easyJet', 'Ryanair'] },
  { iata: 'FRA', city: 'Frankfurt', cityAr: 'فرانكفورت', countryCode: 'DE', countryEn: 'Germany', countryAr: 'المانيا ألمانيا', currency: 'EUR', lat: 50.0379, lon: 8.5622, carriers: ['Lufthansa', 'Condor'] },
  { iata: 'MUC', city: 'Munich', cityAr: 'ميونخ', countryCode: 'DE', countryEn: 'Germany', countryAr: 'المانيا ألمانيا', currency: 'EUR', lat: 48.3537, lon: 11.775, carriers: ['Lufthansa'] },
  { iata: 'BER', city: 'Berlin', cityAr: 'برلين', countryCode: 'DE', countryEn: 'Germany', countryAr: 'المانيا ألمانيا', currency: 'EUR', lat: 52.3667, lon: 13.5033, carriers: ['Lufthansa', 'Eurowings', 'Ryanair'] },
  { iata: 'DUS', city: 'Dusseldorf', cityAr: 'دوسلدورف', countryCode: 'DE', countryEn: 'Germany', countryAr: 'المانيا ألمانيا', currency: 'EUR', lat: 51.2895, lon: 6.7668, carriers: ['Eurowings', 'Lufthansa'] },
  { iata: 'BCN', city: 'Barcelona', cityAr: 'برشلونة', countryCode: 'ES', countryEn: 'Spain', countryAr: 'اسبانيا إسبانيا', currency: 'EUR', lat: 41.2974, lon: 2.0833, carriers: ['Vueling', 'Iberia', 'Ryanair'] },
  { iata: 'MAD', city: 'Madrid', cityAr: 'مدريد', countryCode: 'ES', countryEn: 'Spain', countryAr: 'اسبانيا إسبانيا', currency: 'EUR', lat: 40.4983, lon: -3.5676, carriers: ['Iberia', 'Air Europa'] },
  { iata: 'AGP', city: 'Malaga', cityAr: 'ملقا ماربيا', countryCode: 'ES', countryEn: 'Spain', countryAr: 'اسبانيا إسبانيا', currency: 'EUR', lat: 36.6749, lon: -4.4991, carriers: ['Vueling', 'Ryanair'] },
  { iata: 'AMS', city: 'Amsterdam', cityAr: 'امستردام أمستردام', countryCode: 'NL', countryEn: 'Netherlands', countryAr: 'هولندا', currency: 'EUR', lat: 52.3105, lon: 4.7683, carriers: ['KLM', 'Transavia'] },
  { iata: 'BRU', city: 'Brussels', cityAr: 'بروكسل', countryCode: 'BE', countryEn: 'Belgium', countryAr: 'بلجيكا', currency: 'EUR', lat: 50.9014, lon: 4.4844, nearbyAirports: ['BRU', 'CRL'], carriers: ['Brussels Airlines', 'TUI fly'] },
  { iata: 'CRL', city: 'Brussels Charleroi', cityAr: 'شارلروا بلجيكا', countryCode: 'BE', countryEn: 'Belgium', countryAr: 'بلجيكا', currency: 'EUR', lat: 50.4592, lon: 4.4538, budgetHub: true, nearbyAirports: ['BRU', 'CRL'], carriers: ['Ryanair', 'Wizz Air'] },
  { iata: 'ZRH', city: 'Zurich', cityAr: 'زيورخ', countryCode: 'CH', countryEn: 'Switzerland', countryAr: 'سويسرا', currency: 'CHF', lat: 47.4582, lon: 8.5555, carriers: ['SWISS'] },
  { iata: 'GVA', city: 'Geneva', cityAr: 'جنيف', countryCode: 'CH', countryEn: 'Switzerland', countryAr: 'سويسرا', currency: 'CHF', lat: 46.2381, lon: 6.1089, carriers: ['SWISS', 'easyJet'] },
  { iata: 'VIE', city: 'Vienna', cityAr: 'فيينا', countryCode: 'AT', countryEn: 'Austria', countryAr: 'النمسا', currency: 'EUR', lat: 48.1103, lon: 16.5697, carriers: ['Austrian Airlines', 'Wizz Air', 'Ryanair'] },
  { iata: 'LIS', city: 'Lisbon', cityAr: 'لشبونة', countryCode: 'PT', countryEn: 'Portugal', countryAr: 'البرتغال', currency: 'EUR', lat: 38.7742, lon: -9.1342, carriers: ['TAP Air Portugal', 'Ryanair'] },
  { iata: 'WAW', city: 'Warsaw', cityAr: 'وارسو', countryCode: 'PL', countryEn: 'Poland', countryAr: 'بولندا', currency: 'PLN', lat: 52.1657, lon: 20.9671, carriers: ['LOT Polish Airlines', 'Wizz Air'] },
  { iata: 'PRG', city: 'Prague', cityAr: 'براغ', countryCode: 'CZ', countryEn: 'Czechia', countryAr: 'التشيك', currency: 'CZK', lat: 50.1008, lon: 14.26, carriers: ['Smartwings', 'Ryanair'] },
  { iata: 'BUD', city: 'Budapest', cityAr: 'بودابست', countryCode: 'HU', countryEn: 'Hungary', countryAr: 'المجر هنغاريا', currency: 'HUF', lat: 47.4369, lon: 19.2556, carriers: ['Wizz Air', 'Ryanair'] },
  { iata: 'ARN', city: 'Stockholm', cityAr: 'ستوكهولم', countryCode: 'SE', countryEn: 'Sweden', countryAr: 'السويد', currency: 'SEK', lat: 59.6519, lon: 17.9186, carriers: ['SAS', 'Norwegian'] },
  { iata: 'OSL', city: 'Oslo', cityAr: 'اوسلو أوسلو', countryCode: 'NO', countryEn: 'Norway', countryAr: 'النرويج', currency: 'NOK', lat: 60.1939, lon: 11.1004, carriers: ['SAS', 'Norwegian'] },
  { iata: 'CPH', city: 'Copenhagen', cityAr: 'كوبنهاجن', countryCode: 'DK', countryEn: 'Denmark', countryAr: 'الدنمارك', currency: 'DKK', lat: 55.618, lon: 12.656, carriers: ['SAS', 'Norwegian'] },
  { iata: 'DUB', city: 'Dublin', cityAr: 'دبلن', countryCode: 'IE', countryEn: 'Ireland', countryAr: 'ايرلندا أيرلندا', currency: 'EUR', lat: 53.4213, lon: -6.2701, carriers: ['Aer Lingus', 'Ryanair'] },

  // Asia & Maldives & Thailand & Indonesia & Japan & India & Malaysia
  { iata: 'BKK', city: 'Bangkok', cityAr: 'بانكوك', countryCode: 'TH', countryEn: 'Thailand', countryAr: 'تايلاند', currency: 'THB', lat: 13.69, lon: 100.7501, carriers: ['Thai Airways', 'AirAsia'] },
  { iata: 'HKT', city: 'Phuket', cityAr: 'بوكيت فوكيت', countryCode: 'TH', countryEn: 'Thailand', countryAr: 'تايلاند', currency: 'THB', lat: 8.1132, lon: 98.3169, carriers: ['Thai Airways', 'Bangkok Airways'] },
  { iata: 'KUL', city: 'Kuala Lumpur', cityAr: 'كوالالمبور', countryCode: 'MY', countryEn: 'Malaysia', countryAr: 'ماليزيا', currency: 'MYR', lat: 2.7456, lon: 101.7099, carriers: ['Malaysia Airlines', 'AirAsia'] },
  { iata: 'DPS', city: 'Bali Denpasar', cityAr: 'بالي', countryCode: 'ID', countryEn: 'Indonesia', countryAr: 'اندونيسيا بالي', currency: 'IDR', lat: -8.7482, lon: 115.1672, carriers: ['Garuda Indonesia', 'AirAsia'] },
  { iata: 'CGK', city: 'Jakarta', cityAr: 'جاكرتا', countryCode: 'ID', countryEn: 'Indonesia', countryAr: 'اندونيسيا', currency: 'IDR', lat: -6.1256, lon: 106.6559, carriers: ['Garuda Indonesia', 'Lion Air'] },
  { iata: 'SIN', city: 'Singapore', cityAr: 'سنغافورة', countryCode: 'SG', countryEn: 'Singapore', countryAr: 'سنغافورة', currency: 'SGD', lat: 1.3644, lon: 103.9915, carriers: ['Singapore Airlines', 'Scoot'] },
  { iata: 'MLE', city: 'Male', cityAr: 'مالي المالديف', countryCode: 'MV', countryEn: 'Maldives', countryAr: 'المالديف مالديف', currency: 'USD', lat: 4.1918, lon: 73.5291, carriers: ['Maldivian', 'Emirates', 'Qatar Airways'] },
  { iata: 'DEL', city: 'New Delhi', cityAr: 'دلهي نيودلهي', countryCode: 'IN', countryEn: 'India', countryAr: 'الهند', currency: 'INR', lat: 28.5562, lon: 77.1, carriers: ['Air India', 'IndiGo'] },
  { iata: 'BOM', city: 'Mumbai', cityAr: 'مومباي بومباي', countryCode: 'IN', countryEn: 'India', countryAr: 'الهند', currency: 'INR', lat: 19.0896, lon: 72.8656, carriers: ['Air India', 'IndiGo'] },
  { iata: 'HND', city: 'Tokyo Haneda', cityAr: 'طوكيو هانيدا', countryCode: 'JP', countryEn: 'Japan', countryAr: 'اليابان', currency: 'JPY', lat: 35.5494, lon: 139.7798, nearbyAirports: ['HND', 'NRT'], carriers: ['ANA', 'JAL'] },
  { iata: 'NRT', city: 'Tokyo Narita', cityAr: 'طوكيو ناريتا', countryCode: 'JP', countryEn: 'Japan', countryAr: 'اليابان', currency: 'JPY', lat: 35.772, lon: 140.3929, budgetHub: true, nearbyAirports: ['HND', 'NRT'], carriers: ['Zipair', 'Jetstar Japan'] },
  { iata: 'ICN', city: 'Seoul', cityAr: 'سيول سول', countryCode: 'KR', countryEn: 'South Korea', countryAr: 'كوريا الجنوبية', currency: 'KRW', lat: 37.4602, lon: 126.4407, carriers: ['Korean Air', 'Asiana Airlines'] },
  { iata: 'PEK', city: 'Beijing', cityAr: 'بكين', countryCode: 'CN', countryEn: 'China', countryAr: 'الصين', currency: 'CNY', lat: 40.0799, lon: 116.6031, carriers: ['Air China'] },
  { iata: 'PVG', city: 'Shanghai', cityAr: 'شنغهاي', countryCode: 'CN', countryEn: 'China', countryAr: 'الصين', currency: 'CNY', lat: 31.1443, lon: 121.8083, carriers: ['China Eastern'] },
  { iata: 'MNL', city: 'Manila', cityAr: 'مانيلا', countryCode: 'PH', countryEn: 'Philippines', countryAr: 'الفلبين', currency: 'PHP', lat: 14.5086, lon: 121.0198, carriers: ['Philippine Airlines', 'Cebu Pacific'] },

  // Americas & Africa
  { iata: 'JFK', city: 'New York JFK', cityAr: 'نيويورك', countryCode: 'US', countryEn: 'United States', countryAr: 'امريكا أمريكا الولايات المتحدة', currency: 'USD', lat: 40.6413, lon: -73.7781, nearbyAirports: ['JFK', 'EWR', 'LGA'], carriers: ['Delta', 'JetBlue', 'American Airlines'] },
  { iata: 'EWR', city: 'New York Newark', cityAr: 'نيويورك نيوآرك', countryCode: 'US', countryEn: 'United States', countryAr: 'امريكا أمريكا الولايات المتحدة', currency: 'USD', lat: 40.6895, lon: -74.1745, nearbyAirports: ['JFK', 'EWR', 'LGA'], carriers: ['United Airlines'] },
  { iata: 'LAX', city: 'Los Angeles', cityAr: 'لوس انجلوس', countryCode: 'US', countryEn: 'United States', countryAr: 'امريكا أمريكا الولايات المتحدة', currency: 'USD', lat: 33.9416, lon: -118.4085, carriers: ['United', 'Delta', 'American Airlines'] },
  { iata: 'MIA', city: 'Miami', cityAr: 'ميامي', countryCode: 'US', countryEn: 'United States', countryAr: 'امريكا أمريكا الولايات المتحدة', currency: 'USD', lat: 25.7959, lon: -80.287, carriers: ['American Airlines'] },
  { iata: 'ORD', city: 'Chicago', cityAr: 'شيكاغو', countryCode: 'US', countryEn: 'United States', countryAr: 'امريكا أمريكا', currency: 'USD', lat: 41.9742, lon: -87.9073, carriers: ['United', 'American Airlines'] },
  { iata: 'IAD', city: 'Washington DC', cityAr: 'واشنطن', countryCode: 'US', countryEn: 'United States', countryAr: 'امريكا أمريكا', currency: 'USD', lat: 38.9531, lon: -77.4565, carriers: ['United', 'EgyptAir'] },
  { iata: 'YYZ', city: 'Toronto', cityAr: 'تورونتو', countryCode: 'CA', countryEn: 'Canada', countryAr: 'كندا', currency: 'CAD', lat: 43.6777, lon: -79.6248, carriers: ['Air Canada', 'WestJet'] },
  { iata: 'YUL', city: 'Montreal', cityAr: 'مونتريال', countryCode: 'CA', countryEn: 'Canada', countryAr: 'كندا', currency: 'CAD', lat: 45.4706, lon: -73.7408, carriers: ['Air Canada', 'Air Transat'] },
  { iata: 'GRU', city: 'Sao Paulo', cityAr: 'ساو باولو', countryCode: 'BR', countryEn: 'Brazil', countryAr: 'البرازيل', currency: 'BRL', lat: -23.4356, lon: -46.4731, carriers: ['LATAM', 'Gol'] },
  { iata: 'CUN', city: 'Cancun', cityAr: 'كانكون', countryCode: 'MX', countryEn: 'Mexico', countryAr: 'المكسيك', currency: 'MXN', lat: 21.0365, lon: -86.8771, carriers: ['Aeromexico'] },
  { iata: 'JNB', city: 'Johannesburg', cityAr: 'جوهانسبرج', countryCode: 'ZA', countryEn: 'South Africa', countryAr: 'جنوب افريقيا', currency: 'ZAR', lat: -26.1392, lon: 28.246, carriers: ['South African Airways'] },
  { iata: 'ADD', city: 'Addis Ababa', cityAr: 'اديس ابابا اثيوبيا', countryCode: 'ET', countryEn: 'Ethiopia', countryAr: 'اثيوبيا إثيوبيا', currency: 'ETB', lat: 8.9779, lon: 38.7993, carriers: ['Ethiopian Airlines'] },
  { iata: 'NBO', city: 'Nairobi', cityAr: 'نيروبي كينيا', countryCode: 'KE', countryEn: 'Kenya', countryAr: 'كينيا', currency: 'KES', lat: -1.3192, lon: 36.9278, carriers: ['Kenya Airways'] },
  { iata: 'SYD', city: 'Sydney', cityAr: 'سيدني استراليا', countryCode: 'AU', countryEn: 'Australia', countryAr: 'استراليا أستراليا', currency: 'AUD', lat: -33.9399, lon: 151.1753, carriers: ['Qantas'] },
];

export const GLOBAL_AIRPORT_BY_IATA: Readonly<Record<string, AirportDescriptor>> = (() => {
  const map: Record<string, AirportDescriptor> = { ...AIRPORT_DIRECTORY };
  for (const a of WORLDWIDE_AIRPORTS) {
    if (!map[a.iata]) {
      map[a.iata] = {
        iata: a.iata,
        citySlug: a.city.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        cityName: a.city,
        countryCode: a.countryCode,
        currency: a.currency,
        lat: a.lat,
        lon: a.lon,
        budgetHub: a.budgetHub,
        nearbyAirports: a.nearbyAirports ?? [a.iata],
        flagCarriers: a.carriers,
      };
    }
  }
  return map;
})();

export function searchWorldwideAirports(query: string): GlobalAirportEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return WORLDWIDE_AIRPORTS.slice(0, 20);
  return WORLDWIDE_AIRPORTS.filter(
    (a) =>
      a.iata.toLowerCase() === q ||
      a.iata.toLowerCase().includes(q) ||
      a.city.toLowerCase().includes(q) ||
      (a.cityAr && a.cityAr.includes(query.trim())) ||
      a.countryCode.toLowerCase() === q ||
      a.countryEn.toLowerCase().includes(q) ||
      a.countryAr.includes(query.trim()),
  ).slice(0, 25);
}

export function nearestWorldwideAirport(lat: number, lon: number): GlobalAirportEntry {
  let best = WORLDWIDE_AIRPORTS[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const airport of WORLDWIDE_AIRPORTS) {
    const d = haversineKm(lat, lon, airport.lat, airport.lon);
    if (d < bestDist) {
      bestDist = d;
      best = airport;
    }
  }
  return best;
}
