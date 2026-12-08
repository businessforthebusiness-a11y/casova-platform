import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'core/localization/app_strings.dart';
import 'core/network/backend_api_client.dart';
import 'core/settings/app_settings_store.dart';
import 'core/settings/market_picker_sheet.dart';
import 'core/settings/travel_market.dart';
import 'core/theme/app_theme.dart';
import 'features/account/presentation/account_screen.dart';
import 'features/bookings/presentation/bookings_screen.dart';
import 'features/flights/presentation/flight_search_screen.dart';
import 'features/home/presentation/home_screen.dart';
import 'features/housing/presentation/housing_screen.dart';

class RelocationApp extends StatefulWidget {
  const RelocationApp({super.key});

  @override
  State<RelocationApp> createState() => _RelocationAppState();
}

class _RelocationAppState extends State<RelocationApp> {
  late Locale _locale;
  int _selectedTab = 0;
  late String _marketCode;
  late String _currencyCode;
  String? _destinationKey;
  String? _universityName;
  double? _universityLat;
  double? _universityLon;
  String? _authToken;
  String? _authEmail;
  String? _customApiBaseUrl;
  List<String> _completedChecklistIds = const [];
  final _settingsStore = AppSettingsStore();
  late final BackendApiClient _api;

  @override
  void initState() {
    super.initState();
    final deviceLocale = WidgetsBinding.instance.platformDispatcher.locale;
    _locale = AppStrings.supportedLocales.firstWhere(
      (locale) => locale.languageCode == deviceLocale.languageCode,
      orElse: () => const Locale('en'),
    );
    final defaultMarket = TravelMarket.forLocale(_locale);
    _marketCode = defaultMarket.code;
    _currencyCode = defaultMarket.defaultCurrency;
    _api = BackendApiClient();
    unawaited(_restoreSettings());
  }

  @override
  void dispose() {
    _api.close();
    super.dispose();
  }

  Future<void> _restoreSettings() async {
    final saved = await _settingsStore.load(_locale);
    if (!mounted) return;
    final market = TravelMarket.fromCode(saved.market);
    if (saved.customApiBaseUrl != null && saved.customApiBaseUrl!.isNotEmpty) {
      final uri = Uri.tryParse(saved.customApiBaseUrl!);
      if (uri != null && (uri.scheme == 'http' || uri.scheme == 'https')) {
        _api.updateBaseUri(uri);
      }
    }
    _api.updateAuthToken(saved.authToken);

    setState(() {
      _locale = saved.locale;
      _marketCode = market.code;
      _currencyCode = saved.currency == 'GBP' || saved.currency == 'EUR'
          ? saved.currency
          : market.defaultCurrency;
      _destinationKey = market.cityKeys.contains(saved.destinationKey)
          ? saved.destinationKey
          : null;
      _universityName = saved.universityName;
      _universityLat = saved.universityLat;
      _universityLon = saved.universityLon;
      _authToken = saved.authToken;
      _authEmail = saved.authEmail;
      _customApiBaseUrl = saved.customApiBaseUrl;
      _completedChecklistIds = saved.completedChecklistIds;
    });
  }

  void _changeLocale(Locale locale) {
    setState(() => _locale = locale);
    _persistSettings();
  }

  void _changeMarket(String marketCode) {
    final market = TravelMarket.fromCode(marketCode);
    setState(() {
      _marketCode = market.code;
      _currencyCode = market.defaultCurrency;
      if (!market.cityKeys.contains(_destinationKey)) {
        _destinationKey = null;
        _universityName = null;
        _universityLat = null;
        _universityLon = null;
      }
    });
    _persistSettings();
  }

  void _changeCurrency(String currencyCode) {
    setState(() => _currencyCode = currencyCode);
    _persistSettings();
  }

  void _changeAuth(String? token, String? email) {
    _api.updateAuthToken(token);
    setState(() {
      _authToken = token;
      _authEmail = email;
    });
    _persistSettings();
  }

  void _changeApiBaseUrl(String rawUrl) {
    final uri = Uri.tryParse(rawUrl);
    if (uri == null || (uri.scheme != 'http' && uri.scheme != 'https')) return;
    _api.updateBaseUri(uri);
    setState(() => _customApiBaseUrl = uri.toString());
    _persistSettings();
  }

  void _selectUniversity(String name, double? lat, double? lon) {
    setState(() {
      _universityName = name;
      _universityLat = lat;
      _universityLon = lon;
    });
    _persistSettings();
  }

  void _toggleChecklist(String id) {
    final updated = List<String>.from(_completedChecklistIds);
    if (updated.contains(id)) {
      updated.remove(id);
    } else {
      updated.add(id);
    }
    setState(() => _completedChecklistIds = updated);
    _persistSettings();
  }

  void _persistSettings() {
    unawaited(
      _settingsStore
          .save(
            SavedAppSettings(
              locale: _locale,
              market: _marketCode,
              currency: _currencyCode,
              destinationKey: _destinationKey,
              onboardingSeen: true,
              universityName: _universityName,
              universityLat: _universityLat,
              universityLon: _universityLon,
              authToken: _authToken,
              authEmail: _authEmail,
              customApiBaseUrl: _customApiBaseUrl,
              completedChecklistIds: _completedChecklistIds,
            ),
          )
          .catchError((Object _) {}),
    );
  }

  Future<void> _chooseMarket() async {
    final strings = AppStrings.of(context);
    final selected = await MarketPickerSheet.show(
      context,
      strings: strings,
      selectedMarket: _marketCode,
    );
    if (selected != null) _changeMarket(selected);
  }

  Future<void> _chooseDestination() async {
    final strings = AppStrings.of(context);
    final selected = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (context) =>
          DestinationPickerSheet(strings: strings, marketCode: _marketCode),
    );
    if (selected != null) {
      setState(() {
        _destinationKey = selected;
        _universityName = null;
        _universityLat = null;
        _universityLon = null;
      });
      _persistSettings();
    }
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Casova',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      locale: _locale,
      supportedLocales: AppStrings.supportedLocales,
      localizationsDelegates: const [
        AppStringsDelegate(),
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: Builder(
        builder: (context) {
          final strings = AppStrings.of(context);
          final destination = _destinationKey == null
              ? null
              : strings.text(_destinationKey!);
          final screens = <Widget>[
            HomeScreen(
              destination: destination,
              destinationKey: _destinationKey,
              marketCode: _marketCode,
              universityName: _universityName,
              completedChecklistIds: _completedChecklistIds,
              isSignedIn: _authToken != null,
              api: _api,
              onChooseDestination: _chooseDestination,
              onChooseMarket: _chooseMarket,
              onSelectUniversity: _selectUniversity,
              onToggleChecklist: _toggleChecklist,
              onNavigate: (index) => setState(() => _selectedTab = index),
            ),
            FlightSearchScreen(
              destination: destination,
              destinationKey: _destinationKey,
              marketCode: _marketCode,
              currencyCode: _currencyCode,
              api: _api,
              onChooseDestination: _chooseDestination,
            ),
            HousingScreen(
              destination: destination,
              destinationKey: _destinationKey,
              marketCode: _marketCode,
              currencyCode: _currencyCode,
              api: _api,
              onChooseDestination: _chooseDestination,
              universityLat: _universityLat,
              universityLon: _universityLon,
            ),
            BookingsScreen(
              api: _api,
              marketCode: _marketCode,
              destinationKey: _destinationKey,
              onNavigate: (index) => setState(() => _selectedTab = index),
            ),
            AccountScreen(
              locale: _locale,
              marketCode: _marketCode,
              currencyCode: _currencyCode,
              api: _api,
              authEmail: _authEmail,
              onAuthChanged: _changeAuth,
              onChangeLocale: _changeLocale,
              onChangeMarket: _changeMarket,
              onChangeCurrency: _changeCurrency,
              onChangeApiBaseUrl: _changeApiBaseUrl,
            ),
          ];

          return Scaffold(
            body: IndexedStack(index: _selectedTab, children: screens),
            bottomNavigationBar: NavigationBar(
              selectedIndex: _selectedTab,
              onDestinationSelected: (index) =>
                  setState(() => _selectedTab = index),
              destinations: [
                NavigationDestination(
                  icon: const Icon(Icons.route_outlined),
                  selectedIcon: const Icon(Icons.route_rounded),
                  label: strings.text('tab_home'),
                ),
                NavigationDestination(
                  icon: const Icon(Icons.flight_outlined),
                  selectedIcon: const Icon(Icons.flight_rounded),
                  label: strings.text('tab_flights'),
                ),
                NavigationDestination(
                  icon: const Icon(Icons.home_work_outlined),
                  selectedIcon: const Icon(Icons.home_work_rounded),
                  label: strings.text('tab_housing'),
                ),
                NavigationDestination(
                  icon: const Icon(Icons.luggage_outlined),
                  selectedIcon: const Icon(Icons.luggage_rounded),
                  label: strings.text('tab_bookings'),
                ),
                NavigationDestination(
                  icon: const Icon(Icons.person_outline_rounded),
                  selectedIcon: const Icon(Icons.person_rounded),
                  label: strings.text('tab_account'),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class DestinationPickerSheet extends StatelessWidget {
  const DestinationPickerSheet({
    required this.strings,
    required this.marketCode,
    super.key,
  });

  final AppStrings strings;
  final String marketCode;

  @override
  Widget build(BuildContext context) {
    final cities = TravelMarket.fromCode(marketCode).cityKeys;
    return SafeArea(
      child: Container(
        constraints: const BoxConstraints(maxHeight: 520),
        padding: const EdgeInsets.fromLTRB(22, 12, 22, 20),
        decoration: const BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: AppColors.line,
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
            ),
            const SizedBox(height: 18),
            Text(
              strings.text('choose_city'),
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 4),
            Text(strings.text('destination_prompt')),
            const SizedBox(height: 12),
            Expanded(
              child: ListView.builder(
                itemCount: cities.length,
                itemBuilder: (context, idx) {
                  final key = cities[idx];
                  return Material(
                    color: AppColors.surface,
                    child: ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const CircleAvatar(
                        backgroundColor: AppColors.paleTeal,
                        child: Icon(
                          Icons.location_city_rounded,
                          color: AppColors.teal,
                        ),
                      ),
                      title: Text(
                        strings.text(key),
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      subtitle: Text(cityAirportCodes[key] ?? ''),
                      trailing: const Icon(
                        Icons.arrow_forward_ios_rounded,
                        size: 16,
                      ),
                      onTap: () => Navigator.of(context).pop(key),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}
