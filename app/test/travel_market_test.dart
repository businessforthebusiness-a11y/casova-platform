import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:student_relocation_app/app.dart';
import 'package:student_relocation_app/core/localization/app_strings.dart';
import 'package:student_relocation_app/core/settings/travel_market.dart';

void main() {
  group('travel markets', () {
    test('language defaults to its matching market', () {
      expect(TravelMarket.forLocale(const Locale('it')).code, 'IT');
      expect(TravelMarket.forLocale(const Locale('fr')).code, 'FR');
      expect(TravelMarket.forLocale(const Locale('en')).code, 'GB');
    });

    test('each market has all 8 supported cities and default currency', () {
      expect(TravelMarket.italy.cityKeys, containsAll(['rome', 'milan', 'bologna', 'turin']));
      expect(TravelMarket.italy.cityKeys.length, 8);
      expect(TravelMarket.italy.defaultCurrency, 'EUR');
      expect(TravelMarket.france.cityKeys, containsAll(['paris', 'lyon', 'marseille', 'toulouse']));
      expect(TravelMarket.france.cityKeys.length, 8);
      expect(TravelMarket.france.defaultCurrency, 'EUR');
      expect(TravelMarket.unitedKingdom.cityKeys, containsAll(['london', 'manchester', 'edinburgh']));
      expect(TravelMarket.unitedKingdom.cityKeys.length, 8);
      expect(TravelMarket.unitedKingdom.defaultCurrency, 'GBP');
    });

    test('airport input resolves localized city names and airport codes', () {
      expect(
        airportCodeForInput('Paris', const AppStrings(Locale('en'))),
        'CDG',
      );
      expect(
        airportCodeForInput('Parigi', const AppStrings(Locale('it'))),
        'CDG',
      );
      expect(
        airportCodeForInput('Lyon', const AppStrings(Locale('fr'))),
        'LYS',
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
}
