import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:student_relocation_app/app.dart';
import 'package:student_relocation_app/core/localization/app_strings.dart';
import 'package:student_relocation_app/core/settings/global_places.dart';
import 'package:student_relocation_app/core/settings/travel_market.dart';
import 'package:student_relocation_app/core/widgets/place_picker_sheet.dart';

void main() {
  group('travel markets', () {
    test('language defaults to its matching market', () {
      expect(TravelMarket.forLocale(const Locale('it')).code, 'IT');
      expect(TravelMarket.forLocale(const Locale('fr')).code, 'FR');
      expect(TravelMarket.forLocale(const Locale('en')).code, 'WW');
    });

    test('markets include Egypt, GCC Gulf states, and European hubs', () {
      expect(TravelMarket.italy.cityKeys.length, 8);
      expect(TravelMarket.italy.defaultCurrency, 'EUR');
      expect(TravelMarket.france.cityKeys.length, 8);
      expect(TravelMarket.unitedKingdom.cityKeys.length, 8);
      expect(TravelMarket.unitedKingdom.defaultCurrency, 'GBP');
      expect(TravelMarket.egypt.code, 'EG');
      expect(TravelMarket.egypt.defaultCurrency, 'EGP');
      expect(
        TravelMarket.egypt.cityKeys,
        containsAll(['cairo', 'alexandria', 'sharm_el_sheikh', 'hurghada']),
      );
      expect(TravelMarket.uae.defaultCurrency, 'AED');
      expect(TravelMarket.saudiArabia.defaultCurrency, 'SAR');
      expect(TravelMarket.qatar.defaultCurrency, 'QAR');
      expect(TravelMarket.kuwait.defaultCurrency, 'KWD');
      expect(TravelMarket.bahrain.defaultCurrency, 'BHD');
      expect(TravelMarket.oman.defaultCurrency, 'OMR');
    });

    test('airport input resolves localized city names and Egypt/GCC hubs', () {
      expect(
        airportCodeForInput('Paris', const AppStrings(Locale('en'))),
        'CDG',
      );
      expect(
        airportCodeForInput('Parigi', const AppStrings(Locale('it'))),
        'CDG',
      );
      expect(
        airportCodeForInput('Cairo', const AppStrings(Locale('en'))),
        'CAI',
      );
      expect(
        airportCodeForInput('Dubai', const AppStrings(Locale('en'))),
        'DXB',
      );
      expect(
        airportCodeForInput('Riyadh', const AppStrings(Locale('en'))),
        'RUH',
      );
      expect(
        airportCodeForInput('Kuwait City', const AppStrings(Locale('en'))),
        'KWI',
      );
      expect(airportCodeForInput('lhr', const AppStrings(Locale('en'))), 'LHR');
      expect(
        airportCodeForInput('Atlantis', const AppStrings(Locale('en'))),
        isNull,
      );
    });
  });

  for (final marketCase in [
    ('IT', const Locale('it'), ['Roma', 'Milano'], ['Parigi', 'Lione']),
    ('FR', const Locale('fr'), ['Paris', 'Lyon'], ['Rome', 'Milan']),
    ('GB', const Locale('en'), ['London', 'Manchester'], ['Paris', 'Lyon']),
    ('EG', const Locale('en'), ['Cairo', 'Sharm El Sheikh'], ['Dubai', 'Paris']),
    ('AE', const Locale('en'), ['Dubai', 'Abu Dhabi'], ['Cairo', 'Paris']),
  ]) {
    testWidgets('${marketCase.$1} picker shows only its market cities', (
      tester,
    ) async {
      final strings = AppStrings(marketCase.$2);
      await tester.pumpWidget(
        MaterialApp(
          locale: marketCase.$2,
          supportedLocales: AppStrings.supportedLocales,
          localizationsDelegates: const [
            AppStringsDelegate(),
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          home: Scaffold(
            body: DestinationPickerSheet(
              strings: strings,
              marketCode: marketCase.$1,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      for (final city in marketCase.$3) {
        expect(find.text(city), findsOneWidget);
      }
      for (final city in marketCase.$4) {
        expect(find.text(city), findsNothing);
      }
    });
  }

  test('Arabic locale is supported and translates core navigation and GPS UI', () {
    expect(
      AppStrings.supportedLocales.any((l) => l.languageCode == 'ar'),
      isTrue,
    );
    const ar = AppStrings(Locale('ar'));
    expect(ar.text('flights_title'), contains('الطيران'));
    expect(ar.text('detect_location_gps'), contains('GPS'));
    expect(ar.text('cairo'), 'القاهرة');

    final egyptPlaces = searchGlobalPlaces('مصر');
    expect(egyptPlaces.any((p) => p.iata == 'CAI'), isTrue);
    final ksaPlaces = searchGlobalPlaces('السعودية');
    expect(ksaPlaces.any((p) => p.iata == 'RUH' || p.iata == 'JED'), isTrue);
  });

  testWidgets('PlacePickerSheet renders RTL Arabic layout and filters Egypt/Saudi queries', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        locale: Locale('ar'),
        supportedLocales: AppStrings.supportedLocales,
        localizationsDelegates: [
          AppStringsDelegate(),
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        home: Scaffold(
          body: PlacePickerSheet(
            title: 'اختر بلد أو مطار المغادرة',
            mode: PlacePickerMode.airport,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(Directionality.of(tester.element(find.byType(PlacePickerSheet))), TextDirection.rtl);
    expect(find.textContaining('GPS'), findsWidgets);

    await tester.enterText(find.byType(TextField), 'السعودية');
    await tester.pumpAndSettle();

    expect(find.textContaining('RUH'), findsWidgets);
    expect(find.textContaining('JED'), findsWidgets);
  });
}
