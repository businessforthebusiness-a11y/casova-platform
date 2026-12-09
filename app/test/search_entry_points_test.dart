import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:student_relocation_app/core/localization/app_strings.dart';
import 'package:student_relocation_app/core/network/backend_api_client.dart';
import 'package:student_relocation_app/features/home/presentation/home_screen.dart';
import 'package:student_relocation_app/features/housing/presentation/housing_screen.dart';

void main() {
  testWidgets('home destination card opens the market city picker', (
    tester,
  ) async {
    var destinationPickerOpened = false;
    final api = BackendApiClient();
    addTearDown(api.close);

    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: const [
          AppStringsDelegate(),
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: AppStrings.supportedLocales,
        home: Scaffold(
          body: HomeScreen(
            destination: null,
            destinationKey: null,
            marketCode: 'FR',
            universityName: null,
            completedChecklistIds: const [],
            isSignedIn: false,
            api: api,
            onChooseDestination: () => destinationPickerOpened = true,
            onChooseMarket: () {},
            onSelectUniversity: (_, _, _) {},
            onToggleChecklist: (_) {},
            onNavigate: (_) {},
          ),
        ),
      ),
    );

    await tester.tap(find.text('Choose a city'));
    await tester.pump();

    expect(destinationPickerOpened, isTrue);
  });

  testWidgets('housing city card opens the market city picker', (tester) async {
    var destinationPickerOpened = false;
    final api = BackendApiClient();
    addTearDown(api.close);

    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: const [
          AppStringsDelegate(),
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: AppStrings.supportedLocales,
        home: Scaffold(
          body: HousingScreen(
            destination: null,
            destinationKey: null,
            marketCode: 'FR',
            currencyCode: 'EUR',
            api: api,
            onChooseDestination: () => destinationPickerOpened = true,
          ),
        ),
      ),
    );

    await tester.tap(find.byIcon(Icons.public_rounded));
    await tester.pump();

    expect(destinationPickerOpened, isTrue);
  });
}
