import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'core/auth/casova_auth_service.dart';
import 'core/localization/app_strings.dart';
import 'core/location/device_location_service.dart';
import 'core/network/backend_api_client.dart';
import 'core/settings/app_settings_store.dart';
import 'core/settings/market_picker_sheet.dart';
import 'core/settings/travel_market.dart';
import 'core/theme/app_theme.dart';
import 'core/widgets/place_picker_sheet.dart';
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
  PickedPlace? _detectedOrigin;
  String? _universityName;
  double? _universityLat;
  double? _universityLon;
  String? _authToken;
  String? _authRefreshToken;
  String? _authEmail;
  String? _authDisplayName;
  String? _customApiBaseUrl;
  List<String> _completedChecklistIds = const [];
  Map<String, dynamic>? _cloudCounts;
  final _settingsStore = AppSettingsStore();
  late final BackendApiClient _api;
  late final CasovaAuthService _authService;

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
    _authService = CasovaAuthService(_api);
    _api.onTokenRefresh = _refreshTokenForClient;
    _destinationKey = 'cairo';
    unawaited(_api.warmUp());
    unawaited(_restoreSettings());
  }

  Future<String?> _refreshTokenForClient() async {
    final fresh = await _authService.refreshActiveIdToken(_authRefreshToken);
    if (fresh != null && fresh.isNotEmpty) {
      _authToken = fresh;
      _persistSettings();
    }
    return fresh;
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
      final savedCur = saved.currency.toUpperCase();
      _currencyCode = supportedGlobalCurrencies.contains(savedCur)
          ? savedCur
          : market.defaultCurrency;
      final savedCity = saved.destinationKey?.trim();
      _destinationKey =
          (savedCity != null && savedCity.isNotEmpty) ? savedCity : null;
      _universityName = saved.universityName;
      _universityLat = saved.universityLat;
      _universityLon = saved.universityLon;
      _authToken = saved.authToken;
      _authRefreshToken = saved.authRefreshToken;
      _authEmail = saved.authEmail;
      _authDisplayName = saved.authDisplayName;
      _customApiBaseUrl = saved.customApiBaseUrl;
      _completedChecklistIds = saved.completedChecklistIds;
    });
    if (saved.authToken != null) {
      unawaited(_syncAccountFromCloud());
    }
    if (saved.destinationKey == null || saved.destinationKey!.isEmpty) {
      unawaited(_autoDetectGeoIp());
    }
  }

  Future<void> _autoDetectGeoIp() async {
    final locator = DeviceLocationService();
    try {
      final detected = await locator.detectLocation(
        useGps: false,
        customApiBaseUrl: _customApiBaseUrl,
      );
      if (!mounted || detected == null || !detected.detected) return;
      final isAr = _locale.languageCode == 'ar';
      final cityTitle = isAr && detected.cityNameAr.isNotEmpty
          ? detected.cityNameAr
          : detected.cityName;
      setState(() {
        _detectedOrigin = PickedPlace(
          displayLabel: '$cityTitle (${detected.primaryAirport})',
          iataCode: detected.primaryAirport,
          cityName: cityTitle,
          citySlug: detected.citySlug,
          countryCode: detected.countryCode,
          flag: _countryFlagEmoji(detected.countryCode),
        );
        if (_destinationKey == null) {
          _marketCode = TravelMarket.fromCode(detected.countryCode).code;
          if (supportedGlobalCurrencies.contains(detected.currency)) {
            _currencyCode = detected.currency;
          }
          _destinationKey = cityAirportCodes.containsKey(detected.citySlug)
              ? detected.citySlug
              : detected.cityName;
        }
      });
    } finally {
      locator.close();
    }
  }

  Future<void> _syncAccountFromCloud() async {
    if (_api.authToken == null) return;
    final res = await _api.getDashboard();
    if (!mounted || !res.isSuccess) return;
    final profile = res.body['profile'] as Map?;
    final plan = res.body['plan'] as Map?;
    final counts = res.body['counts'] as Map?;
    setState(() {
      if (profile?['displayName'] is String &&
          (profile!['displayName'] as String).isNotEmpty) {
        _authDisplayName = profile['displayName'] as String;
      }
      if (profile?['email'] is String) {
        _authEmail = profile!['email'] as String;
      }
      if (profile?['locale'] is String) {
        final loc = AppStringsLocale.fromCode(profile!['locale'] as String);
        if (loc != null) _locale = loc;
      }
      if (plan != null) {
        final planMarket = TravelMarket.fromCode('${plan['market'] ?? _marketCode}');
        _marketCode = planMarket.code;
        final cloudCur = plan['currency']?.toString().toUpperCase();
        if (cloudCur != null && supportedGlobalCurrencies.contains(cloudCur)) {
          _currencyCode = cloudCur;
        }
        if (plan['city'] is String &&
            (plan['city'] as String).trim().isNotEmpty) {
          _destinationKey = (plan['city'] as String).trim();
        }
        if (plan['universityName'] is String) {
          _universityName = plan['universityName'] as String;
        }
        if (plan['checklistJson'] is List) {
          _completedChecklistIds = (plan['checklistJson'] as List)
              .whereType<String>()
              .toList();
        }
      }
      if (counts != null) {
        _cloudCounts = Map<String, dynamic>.from(counts);
      }
    });
    _persistSettings();
  }

  void _pushPlanToCloud() {
    if (_api.authToken == null) return;
    unawaited(
      _api.updateMe({
        'locale': _locale.languageCode,
        'homeMarket': _marketCode,
        'preferredCurrency': _currencyCode,
      }).catchError((Object _) => ApiResponse.unreachable()),
    );
    final city = _destinationKey ?? TravelMarket.fromCode(_marketCode).cityKeys.first;
    unawaited(
      _api.upsertPlan({
        'market': _marketCode,
        'city': city,
        if (_universityName != null) 'universityName': _universityName,
        'currency': _currencyCode,
        'checklistJson': _completedChecklistIds,
      }).catchError((Object _) => ApiResponse.unreachable()),
    );
  }

  void _changeLocale(Locale locale) {
    setState(() => _locale = locale);
    _persistSettings();
    _pushPlanToCloud();
  }

  void _changeMarket(String marketCode) {
    final market = TravelMarket.fromCode(marketCode);
    setState(() {
      _marketCode = market.code;
      if (!supportedGlobalCurrencies.contains(_currencyCode)) {
        _currencyCode = market.defaultCurrency;
      }
      if (market.code != 'WW' && !market.cityKeys.contains(_destinationKey)) {
        _destinationKey = null;
        _universityName = null;
        _universityLat = null;
        _universityLon = null;
      }
    });
    _persistSettings();
    _pushPlanToCloud();
  }

  void _changeCurrency(String currencyCode) {
    setState(() => _currencyCode = currencyCode);
    _persistSettings();
    _pushPlanToCloud();
  }

  Future<void> _changeAuth(
    String? token,
    String? refreshToken,
    String? email,
    String? displayName,
  ) async {
    _api.updateAuthToken(token);
    setState(() {
      _authToken = token;
      _authRefreshToken = refreshToken;
      _authEmail = email;
      _authDisplayName = displayName;
      if (token == null) _cloudCounts = null;
    });
    _persistSettings();
    if (token != null) {
      await _syncAccountFromCloud();
    }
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
    _pushPlanToCloud();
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
    _pushPlanToCloud();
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
              authRefreshToken: _authRefreshToken,
              authEmail: _authEmail,
              authDisplayName: _authDisplayName,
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
    final selected = await PlacePickerSheet.show(
      context,
      title: strings.text('choose_city'),
      mode: PlacePickerMode.city,
      api: _api,
    );
    if (selected != null) {
      setState(() {
        _destinationKey = cityAirportCodes.containsKey(selected.citySlug)
            ? selected.citySlug
            : selected.cityName;
        _universityName = null;
        _universityLat = null;
        _universityLon = null;
      });
      _persistSettings();
      _pushPlanToCloud();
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
              : _formatCityDisplay(strings, _destinationKey!);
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
              detectedOrigin: _detectedOrigin,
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
              authService: _authService,
              authEmail: _authEmail,
              authDisplayName: _authDisplayName,
              destinationKey: _destinationKey,
              universityName: _universityName,
              completedChecklistCount: _completedChecklistIds.length,
              cloudCounts: _cloudCounts,
              onAuthChanged: _changeAuth,
              onChangeLocale: _changeLocale,
              onChangeMarket: _changeMarket,
              onChangeCurrency: _changeCurrency,
              onChangeApiBaseUrl: _changeApiBaseUrl,
              onSyncAccount: _syncAccountFromCloud,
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

String _countryFlagEmoji(String cc) => switch (cc.toUpperCase()) {
  'EG' => '🇪🇬',
  'AE' => '🇦🇪',
  'SA' => '🇸🇦',
  'QA' => '🇶🇦',
  'KW' => '🇰🇼',
  'BH' => '🇧🇭',
  'OM' => '🇴🇲',
  'JO' => '🇯🇴',
  'LB' => '🇱🇧',
  'MA' => '🇲🇦',
  'TN' => '🇹🇳',
  'TR' => '🇹🇷',
  'GB' => '🇬🇧',
  'FR' => '🇫🇷',
  'IT' => '🇮🇹',
  'DE' => '🇩🇪',
  'ES' => '🇪🇸',
  'NL' => '🇳🇱',
  'US' => '🇺🇸',
  'CA' => '🇨🇦',
  'JP' => '🇯🇵',
  _ => '🌍',
};

String _formatCityDisplay(AppStrings strings, String keyOrCity) {
  final translated = strings.text(keyOrCity);
  if (translated != keyOrCity) return translated;
  return keyOrCity
      .split('_')
      .map((w) => w.isEmpty ? '' : '${w[0].toUpperCase()}${w.substring(1)}')
      .join(' ');
}

class DestinationPickerSheet extends StatefulWidget {
  const DestinationPickerSheet({
    required this.strings,
    required this.marketCode,
    this.api,
    super.key,
  });

  final AppStrings strings;
  final String marketCode;
  final BackendApiClient? api;

  @override
  State<DestinationPickerSheet> createState() => _DestinationPickerSheetState();
}

class _DestinationPickerSheetState extends State<DestinationPickerSheet> {
  final _searchController = TextEditingController();
  Timer? _debounce;
  List<Map<String, dynamic>> _remotePlaces = const [];
  bool _searchingRemote = false;

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  void _onQueryChanged(String value) {
    setState(() {});
    _debounce?.cancel();
    final q = value.trim();
    if (q.length < 2 || widget.api == null) {
      setState(() {
        _remotePlaces = const [];
        _searchingRemote = false;
      });
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 280), () async {
      if (!mounted) return;
      setState(() => _searchingRemote = true);
      final res = await widget.api!.searchPlaces(q);
      if (!mounted) return;
      final places = res.isSuccess && res.body['places'] is List
          ? (res.body['places'] as List)
              .whereType<Map>()
              .map((m) => Map<String, dynamic>.from(m))
              .toList()
          : <Map<String, dynamic>>[];
      setState(() {
        _remotePlaces = places;
        _searchingRemote = false;
      });
    });
  }

  @override
  Widget build(BuildContext context) {
    final query = _searchController.text.trim();
    final lower = query.toLowerCase();
    final baseCities = TravelMarket.fromCode(widget.marketCode).cityKeys;
    final filteredKeys = query.isEmpty
        ? baseCities
        : baseCities.where((key) {
            final label = _formatCityDisplay(widget.strings, key).toLowerCase();
            final airport = (cityAirportCodes[key] ?? '').toLowerCase();
            return key.contains(lower) ||
                label.contains(lower) ||
                airport.contains(lower);
          }).toList();

    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(context).viewInsets.bottom,
        ),
        child: Container(
          constraints: const BoxConstraints(maxHeight: 560),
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
              const SizedBox(height: 16),
              Text(
                widget.strings.text('choose_city'),
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 4),
              Text(widget.strings.text('destination_prompt')),
              const SizedBox(height: 12),
              TextField(
                controller: _searchController,
                onChanged: _onQueryChanged,
                textInputAction: TextInputAction.search,
                onSubmitted: (val) {
                  if (val.trim().length >= 2) {
                    Navigator.of(context).pop(val.trim());
                  }
                },
                decoration: InputDecoration(
                  hintText: 'Search any city worldwide (Cairo, Dubai, Tokyo...)',
                  prefixIcon: const Icon(Icons.search_rounded),
                  suffixIcon: _searchingRemote
                      ? const Padding(
                          padding: EdgeInsets.all(12),
                          child: SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                        )
                      : (query.isNotEmpty
                          ? IconButton(
                              icon: const Icon(Icons.clear_rounded),
                              onPressed: () {
                                _searchController.clear();
                                _onQueryChanged('');
                              },
                            )
                          : null),
                ),
              ),
              if (query.length >= 2) ...[
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: () => Navigator.of(context).pop(query),
                    icon: const Icon(Icons.public_rounded),
                    label: Text('Use "$query" (Global search)'),
                  ),
                ),
              ],
              const SizedBox(height: 8),
              Expanded(
                child: ListView(
                  children: [
                    ..._remotePlaces.map((place) {
                      final name = place['name']?.toString() ?? '';
                      final country = place['countryCode']?.toString() ?? '';
                      final slug = place['slug']?.toString() ?? name;
                      final airport = place['primaryAirport']?.toString() ?? '';
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const CircleAvatar(
                          backgroundColor: AppColors.paleTeal,
                          child: Icon(
                            Icons.travel_explore_rounded,
                            color: AppColors.teal,
                          ),
                        ),
                        title: Text(name),
                        subtitle: Text(
                          [country, airport].where((e) => e.isNotEmpty).join(' · '),
                        ),
                        trailing: const Icon(
                          Icons.arrow_forward_ios_rounded,
                          size: 16,
                        ),
                        onTap: () => Navigator.of(context).pop(
                          cityAirportCodes.containsKey(slug) ? slug : name,
                        ),
                      );
                    }),
                    ...filteredKeys.map(
                      (key) => Material(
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
                            _formatCityDisplay(widget.strings, key),
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          subtitle: Text(cityAirportCodes[key] ?? ''),
                          trailing: const Icon(
                            Icons.arrow_forward_ios_rounded,
                            size: 16,
                          ),
                          onTap: () => Navigator.of(context).pop(key),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
