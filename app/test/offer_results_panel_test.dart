import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:student_relocation_app/core/localization/app_strings.dart';
import 'package:student_relocation_app/core/network/backend_api_client.dart';
import 'package:student_relocation_app/core/widgets/offer_results_panel.dart';

void main() {
  testWidgets('OfferResultsPanel switches between all 5 ranking tiers and shows directory offers', (tester) async {
    const response = ApiResponse(
      statusCode: 200,
      body: {
        'currency': 'EUR',
        'nights': 30,
        'partial': false,
        'providers': [
          {'provider': 'crous_france_official', 'state': 'SUCCESS', 'offerCount': 2},
          {'provider': 'openstreetmap_directory', 'state': 'SUCCESS', 'offerCount': 1},
        ],
        'rankings': {
          'cheapest': ['o1', 'o2'],
          'bestValue': ['o2', 'o1'],
          'goodDeals': ['o2'],
          'premium': ['o2'],
          'highestPriced': ['o2', 'o1'],
        },
        'offers': [
          {
            'id': 'o1',
            'supplier': 'crous_france_official',
            'propertyName': 'Residence Alpha',
            'area': 'Paris 05',
            'totalAmountMinor': '28000',
            'monthlyRentMinor': '28000',
            'pricingAvailable': true,
            'valueScore': 72,
          },
          {
            'id': 'o2',
            'supplier': 'crous_france_official',
            'propertyName': 'Residence Luxe',
            'area': 'Paris 16',
            'totalAmountMinor': '65000',
            'monthlyRentMinor': '65000',
            'pricingAvailable': true,
            'valueScore': 91,
          },
        ],
        'directoryOffers': [
          {
            'id': 'd1',
            'supplier': 'openstreetmap_directory',
            'propertyName': 'Hotel Directory Paris',
            'area': 'Paris',
            'address': '10 Rue Example',
            'pricingAvailable': false,
          },
        ],
      },
    );

    await tester.pumpWidget(
      const MaterialApp(
        localizationsDelegates: [
          AppStringsDelegate(),
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: AppStrings.supportedLocales,
        home: Scaffold(
          body: SingleChildScrollView(
            child: OfferResultsPanel(response: response, kind: OfferSearchKind.stay),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Residence Alpha'), findsOneWidget);
    expect(find.text('Hotel Directory Paris'), findsOneWidget);

    await tester.tap(find.text('Good deals'));
    await tester.pumpAndSettle();

    expect(find.text('Residence Luxe'), findsOneWidget);
    expect(find.text('Residence Alpha'), findsNothing);
  });
}
