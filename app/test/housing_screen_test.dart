import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:student_relocation_app/core/localization/app_strings.dart';
import 'package:student_relocation_app/core/network/backend_api_client.dart';
import 'package:student_relocation_app/features/housing/presentation/housing_screen.dart';

void main() {
  testWidgets(
    'housing search sends the selected French-market city, dates, and renders 5-tier offers',
    (tester) async {
      final api = _RecordingTravelSearchApi();

      await tester.pumpWidget(
        MaterialApp(
          locale: const Locale('fr'),
          supportedLocales: AppStrings.supportedLocales,
          localizationsDelegates: const [
            AppStringsDelegate(),
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          home: Scaffold(
            body: HousingScreen(
              destination: 'Paris',
              destinationKey: 'paris',
              marketCode: 'FR',
              currencyCode: 'EUR',
              api: api,
              onChooseDestination: () {},
            ),
          ),
        ),
      );

      await tester.ensureVisible(find.text('Choisir une date').first);
      await tester.tap(find.text('Choisir une date').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.text('Choisir une date').first);
      await tester.tap(find.text('Choisir une date').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.text('Rechercher un logement'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Rechercher un logement'));
      await tester.pumpAndSettle();

      expect(api.housingRequest, isNotNull);
      expect(api.housingRequest!['market'], 'FR');
      expect(api.housingRequest!['city'], 'paris');
      expect(api.housingRequest!['stayType'], 'STUDENT_HOUSING');
      expect(api.housingRequest!['currency'], 'EUR');
      expect(find.text('Résidence Rollin'), findsOneWidget);
      expect(find.text('Bons plans'), findsOneWidget);
    },
  );
}

class _RecordingTravelSearchApi implements TravelSearchApi {
  Map<String, Object?>? housingRequest;

  @override
  Future<ApiResponse> searchFlights(Map<String, Object?> request) async =>
      throw UnimplementedError('This test only covers lodging search.');

  @override
  Future<ApiResponse> searchHousing(Map<String, Object?> request) async {
    housingRequest = Map<String, Object?>.of(request);
    return const ApiResponse(
      statusCode: 200,
      body: {
        'currency': 'EUR',
        'nights': 30,
        'partial': false,
        'providers': [
          {
            'provider': 'crous_france_official',
            'state': 'SUCCESS',
            'offerCount': 1,
            'durationMs': 42,
          },
        ],
        'rankings': {
          'cheapest': ['crous_france_official:crous_1114_0'],
          'bestValue': ['crous_france_official:crous_1114_0'],
          'goodDeals': ['crous_france_official:crous_1114_0'],
          'premium': ['crous_france_official:crous_1114_0'],
          'highestPriced': ['crous_france_official:crous_1114_0'],
        },
        'offers': [
          {
            'id': 'crous_france_official:crous_1114_0',
            'supplier': 'crous_france_official',
            'supplierOfferId': 'crous_1114_0',
            'propertyName': 'Résidence Rollin',
            'area': 'Paris 05',
            'totalAmountMinor': '37922',
            'monthlyRentMinor': '37922',
            'pricingAvailable': true,
            'valueScore': 88,
          },
        ],
        'directoryOffers': [],
      },
    );
  }
}
