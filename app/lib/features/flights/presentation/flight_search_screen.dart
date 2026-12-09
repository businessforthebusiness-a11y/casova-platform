import 'package:flutter/material.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/location/device_location_service.dart';
import '../../../core/network/backend_api_client.dart';
import '../../../core/settings/global_places.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/motion_widgets.dart';
import '../../../core/widgets/offer_results_panel.dart';
import '../../../core/widgets/place_picker_sheet.dart';
import '../../../core/widgets/product_widgets.dart';

class FlightSearchScreen extends StatefulWidget {
  const FlightSearchScreen({
    required this.destination,
    required this.destinationKey,
    required this.marketCode,
    required this.currencyCode,
    required this.api,
    required this.onChooseDestination,
    this.detectedOrigin,
    super.key,
  });

  final String? destination;
  final String? destinationKey;
  final String marketCode;
  final String currencyCode;
  final TravelSearchApi api;
  final VoidCallback onChooseDestination;
  final PickedPlace? detectedOrigin;

  @override
  State<FlightSearchScreen> createState() => _FlightSearchScreenState();
}

class _FlightSearchScreenState extends State<FlightSearchScreen> {
  PickedPlace _origin = const PickedPlace(
    displayLabel: 'Cairo (CAI)',
    iataCode: 'CAI',
    cityName: 'Cairo',
    citySlug: 'cairo',
    countryCode: 'EG',
    flag: '🇪🇬',
  );
  PickedPlace _dest = const PickedPlace(
    displayLabel: 'Dubai (DXB)',
    iataCode: 'DXB',
    cityName: 'Dubai',
    citySlug: 'dubai',
    countryCode: 'AE',
    flag: '🇦🇪',
  );

  late DateTime _departure;
  late DateTime _return;
  bool _roundTrip = true;
  int _travellers = 1;
  bool _showOptionalPrefs = false;
  String _cabinClass = 'ECONOMY';
  double _swapTurns = 0;
  bool _isSearching = false;
  ApiResponse? _searchResponse;
  bool _originEdited = false;
  bool _destinationEdited = false;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _departure = now.add(const Duration(days: 7));
    _return = now.add(const Duration(days: 14));
    if (widget.detectedOrigin != null) {
      _origin = widget.detectedOrigin!;
    }
    _syncDestinationFromParent();
  }

  @override
  void didUpdateWidget(covariant FlightSearchScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_originEdited &&
        widget.detectedOrigin != null &&
        oldWidget.detectedOrigin?.iataCode != widget.detectedOrigin?.iataCode) {
      _origin = widget.detectedOrigin!;
      _searchResponse = null;
    }
    if (!_destinationEdited &&
        oldWidget.destinationKey != widget.destinationKey) {
      _syncDestinationFromParent();
      _searchResponse = null;
    }
  }

  void _syncDestinationFromParent() {
    final candidate = widget.destinationKey ?? widget.destination ?? '';
    final place = findPlaceByCodeOrCity(candidate);
    if (place != null && place.iata != _origin.iataCode) {
      _dest = PickedPlace(
        displayLabel: '${place.city} (${place.iata})',
        iataCode: place.iata,
        cityName: place.city,
        citySlug: place.citySlug,
        countryCode: place.countryCode,
        flag: place.flag,
      );
    }
  }

  Future<void> _pickPlace({required bool isOrigin}) async {
    final strings = AppStrings.of(context);
    final apiClient =
        widget.api is BackendApiClient ? widget.api as BackendApiClient : null;
    final picked = await PlacePickerSheet.show(
      context,
      title: isOrigin
          ? strings.text('pick_origin_title')
          : strings.text('pick_dest_title'),
      mode: PlacePickerMode.airport,
      api: apiClient,
    );
    if (picked == null || !mounted) return;
    setState(() {
      if (isOrigin) {
        _origin = picked;
        _originEdited = true;
      } else {
        _dest = picked;
        _destinationEdited = true;
      }
      _searchResponse = null;
    });
  }

  Future<void> _detectOriginWithGps() async {
    final strings = AppStrings.of(context);
    final service = DeviceLocationService();
    try {
      final loc = await service.detectLocation(useGps: true);
      if (!mounted) return;
      if (loc == null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(strings.text('location_unavailable'))),
        );
        return;
      }
      final isAr = strings.locale.languageCode == 'ar';
      final city = isAr ? loc.cityNameAr : loc.cityName;
      setState(() {
        _origin = PickedPlace(
          displayLabel: '$city (${loc.primaryAirport})',
          iataCode: loc.primaryAirport,
          cityName: city,
          citySlug: loc.citySlug,
          countryCode: loc.countryCode,
          flag: _flagForIso(loc.countryCode),
        );
        _originEdited = true;
        if (_dest.iataCode == loc.primaryAirport) {
          _dest = const PickedPlace(
            displayLabel: 'Dubai (DXB)',
            iataCode: 'DXB',
            cityName: 'Dubai',
            citySlug: 'dubai',
            countryCode: 'AE',
            flag: '🇦🇪',
          );
        }
        _searchResponse = null;
      });
    } finally {
      service.close();
    }
  }

  Future<void> _pickDate({required bool isReturn}) async {
    final strings = AppStrings.of(context);
    final now = DateTime.now();
    final minDate = isReturn ? _departure.add(const Duration(days: 1)) : now;
    final initial = isReturn
        ? (_return.isAfter(_departure) ? _return : minDate)
        : (_departure.isBefore(now) ? now : _departure);
    final date = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: minDate,
      lastDate: DateTime(now.year + 2),
      helpText: strings.text('choose_date'),
    );
    if (date == null) return;
    setState(() {
      if (isReturn) {
        _return = date;
      } else {
        _departure = date;
        if (!_return.isAfter(date)) {
          _return = date.add(const Duration(days: 7));
        }
      }
    });
  }

  void _swapRoute() {
    setState(() {
      final prev = _origin;
      _origin = _dest;
      _dest = prev;
      _swapTurns += 0.5;
      _destinationEdited = true;
      _searchResponse = null;
    });
  }

  Future<void> _search() async {
    final strings = AppStrings.of(context);
    if (_origin.iataCode == _dest.iataCode) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(strings.text('route_missing'))),
      );
      return;
    }

    setState(() {
      _isSearching = true;
      _searchResponse = null;
    });

    final response = await widget.api.searchFlights({
      'market': 'WW',
      'origin': _origin.iataCode,
      'destination': _dest.iataCode,
      'departureDate': _dateForApi(_departure),
      'tripType': _roundTrip ? 'ROUND_TRIP' : 'ONE_WAY',
      if (_roundTrip) 'returnDate': _dateForApi(_return),
      'travellers': _travellers,
      'currency': widget.currencyCode,
      if (_cabinClass != 'ECONOMY') 'cabinClass': _cabinClass,
    });
    if (!mounted) return;
    setState(() {
      _isSearching = false;
      _searchResponse = response;
    });
  }

  String _dateForApi(DateTime date) =>
      '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';

  String _responseMessage(AppStrings strings, ApiResponse response) =>
      switch (response.code) {
        'BACKEND_UNREACHABLE' => strings.text('backend_unreachable'),
        'FLIGHT_SUPPLIERS_NOT_CONFIGURED' ||
        'FLIGHT_SUPPLIERS_UNAVAILABLE' => strings.text('supplier_unavailable'),
        _ => response.message ?? strings.text('search_failed'),
      };

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final apiClient =
        widget.api is BackendApiClient ? widget.api as BackendApiClient : null;

    final response = _searchResponse;
    return ScreenPadding(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AnimatedFadeSlide(
            child: HeroHeaderBanner(
              badge: strings.locale.languageCode == 'ar'
                  ? '🌍 كل دول العالم · بدون قيود'
                  : '🌍 ALL COUNTRIES · ZERO LIMITS',
              title: strings.text('flights_title'),
              subtitle: strings.text('flights_subtitle'),
              trailing: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    tooltip: strings.text('detect_location_gps'),
                    onPressed: _detectOriginWithGps,
                    style: IconButton.styleFrom(
                      foregroundColor: Colors.white,
                      backgroundColor: const Color(0x28FFFFFF),
                    ),
                    icon: const Icon(Icons.my_location_rounded, size: 18),
                  ),
                  const SizedBox(width: 6),
                  TextButton(
                    onPressed: widget.onChooseDestination,
                    style: TextButton.styleFrom(
                      foregroundColor: Colors.white,
                      backgroundColor: const Color(0x22FFFFFF),
                    ),
                    child: Text(
                      widget.currencyCode,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          AnimatedFadeSlide(
            delayMs: 70,
            child: SurfaceCard(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SegmentedButton<bool>(
                    segments: [
                      ButtonSegment(
                        value: true,
                        label: Text(strings.text('round_trip')),
                        icon: const Icon(Icons.sync_alt_rounded),
                      ),
                      ButtonSegment(
                        value: false,
                        label: Text(strings.text('one_way')),
                        icon: const Icon(Icons.arrow_forward_rounded),
                      ),
                    ],
                    selected: {_roundTrip},
                    onSelectionChanged: (selected) =>
                        setState(() => _roundTrip = selected.first),
                    showSelectedIcon: false,
                  ),
                  const SizedBox(height: 14),
                  Stack(
                    alignment: AlignmentDirectional.centerEnd,
                    children: [
                      Column(
                        children: [
                          _AirportSelectorCard(
                            label: strings.text('from_label'),
                            place: _origin,
                            icon: Icons.flight_takeoff_rounded,
                            onTap: () => _pickPlace(isOrigin: true),
                          ),
                          const SizedBox(height: 10),
                          _AirportSelectorCard(
                            label: strings.text('to_label'),
                            place: _dest,
                            icon: Icons.flight_land_rounded,
                            onTap: () => _pickPlace(isOrigin: false),
                          ),
                        ],
                      ),
                      Positioned.directional(
                        textDirection: Directionality.of(context),
                        end: 14,
                        child: Tooltip(
                          message: strings.text('swap_route'),
                          child: GestureDetector(
                            onTap: _swapRoute,
                          child: Container(
                            width: 42,
                            height: 42,
                            decoration: BoxDecoration(
                              color: AppColors.ink,
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: AppColors.surface,
                                width: 3,
                              ),
                              boxShadow: const [
                                BoxShadow(
                                  color: Color(0x22000000),
                                  blurRadius: 8,
                                  offset: Offset(0, 3),
                                ),
                              ],
                            ),
                            child: AnimatedRotation(
                              turns: _swapTurns,
                              duration: const Duration(milliseconds: 300),
                              curve: Curves.easeOutBack,
                              child: const Icon(
                                Icons.swap_vert_rounded,
                                color: Colors.white,
                                size: 22,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: DestinationField(
                          label: strings.text('departure_date'),
                          value: MaterialLocalizations.of(context)
                              .formatMediumDate(_departure),
                          hint: strings.text('choose_date'),
                          icon: Icons.calendar_month_rounded,
                          onTap: () => _pickDate(isReturn: false),
                        ),
                      ),
                      if (_roundTrip) ...[
                        const SizedBox(width: 10),
                        Expanded(
                          child: DestinationField(
                            label: strings.text('return_date'),
                            value: MaterialLocalizations.of(context)
                                .formatMediumDate(_return),
                            hint: strings.text('choose_date'),
                            icon: Icons.event_available_rounded,
                            onTap: () => _pickDate(isReturn: true),
                          ),
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: AppColors.canvas,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: AppColors.line),
                          ),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.person_outline_rounded,
                                color: AppColors.teal,
                                size: 20,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  '$_travellers ${strings.text('adult_count')}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: Theme.of(context).textTheme.titleSmall,
                                ),
                              ),
                              IconButton(
                                onPressed: _travellers > 1
                                    ? () => setState(() => _travellers--)
                                    : null,
                                icon: const Icon(
                                  Icons.remove_circle_outline_rounded,
                                  size: 20,
                                ),
                                padding: EdgeInsets.zero,
                                constraints: const BoxConstraints(
                                  minWidth: 32,
                                  minHeight: 32,
                                ),
                                visualDensity: VisualDensity.compact,
                              ),
                              IconButton(
                                onPressed: _travellers < 9
                                    ? () => setState(() => _travellers++)
                                    : null,
                                icon: const Icon(
                                  Icons.add_circle_outline_rounded,
                                  size: 20,
                                ),
                                padding: EdgeInsets.zero,
                                constraints: const BoxConstraints(
                                  minWidth: 32,
                                  minHeight: 32,
                                ),
                                visualDensity: VisualDensity.compact,
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      ActionChip(
                        avatar: Icon(
                          _showOptionalPrefs
                              ? Icons.expand_less_rounded
                              : Icons.tune_rounded,
                          size: 16,
                        ),
                        label: Text(
                          _cabinClass == 'ECONOMY'
                              ? strings.text('optional_filters')
                              : _cabinClass,
                        ),
                        onPressed: () => setState(
                          () => _showOptionalPrefs = !_showOptionalPrefs,
                        ),
                      ),
                    ],
                  ),
                  AnimatedCrossFade(
                    firstChild: const SizedBox.shrink(),
                    secondChild: Padding(
                      padding: const EdgeInsets.only(top: 10),
                      child: SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: [
                            for (final c in const [
                              ('ECONOMY', 'All / Economy'),
                              ('PREMIUM_ECONOMY', 'Premium'),
                              ('BUSINESS', 'Business'),
                              ('FIRST', 'First Class'),
                            ])
                              Padding(
                                padding: const EdgeInsetsDirectional.only(end: 8),
                                child: ChoiceChip(
                                  label: Text(c.$2),
                                  selected: _cabinClass == c.$1,
                                  onSelected: (_) =>
                                      setState(() => _cabinClass = c.$1),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                    crossFadeState: _showOptionalPrefs
                        ? CrossFadeState.showSecond
                        : CrossFadeState.showFirst,
                    duration: const Duration(milliseconds: 220),
                  ),
                  const SizedBox(height: 14),
                  PrimaryActionButton(
                    label: _isSearching
                        ? strings.text('searching')
                        : '${strings.text('search_flights')} (${_origin.iataCode} → ${_dest.iataCode})',
                    icon: Icons.search_rounded,
                    onPressed: _isSearching ? null : _search,
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          AnimatedSwitcher(
            duration: const Duration(milliseconds: 300),
            child: _isSearching
                ? const SearchResultsSkeleton(key: ValueKey('loading'), itemCount: 3)
                : response == null
                    ? const SizedBox.shrink()
                    : response.isSuccess
                        ? OfferResultsPanel(
                            key: ValueKey('ok_${_origin.iataCode}_${_dest.iataCode}'),
                            response: response,
                            kind: OfferSearchKind.flight,
                            api: apiClient,
                          )
                        : Column(
                            key: const ValueKey('err'),
                            children: [
                              NoticeCard(
                                title: strings.text('search_failed'),
                                message: _responseMessage(strings, response),
                                icon: Icons.wifi_tethering_error_rounded,
                                color: AppColors.paleAmber,
                              ),
                              const SizedBox(height: 10),
                              SizedBox(
                                width: double.infinity,
                                child: OutlinedButton.icon(
                                  onPressed: _search,
                                  icon: const Icon(Icons.refresh_rounded),
                                  label: Text(strings.text('retry_search')),
                                ),
                              ),
                            ],
                          ),
          ),
        ],
      ),
    );
  }
}

class _AirportSelectorCard extends StatelessWidget {
  const _AirportSelectorCard({
    required this.label,
    required this.place,
    required this.icon,
    required this.onTap,
  });

  final String label;
  final PickedPlace place;
  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(18),
    child: Container(
      padding: const EdgeInsetsDirectional.fromSTEB(14, 12, 54, 12),
      decoration: BoxDecoration(
        color: AppColors.canvas,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.line),
      ),
      child: Row(
        children: [
          Container(
            width: 44,
            height: 44,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: AppColors.paleTeal,
              borderRadius: BorderRadius.circular(13),
            ),
            child: Text(place.flag, style: const TextStyle(fontSize: 22)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: AppColors.mutedInk,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  '${place.cityName} (${place.iataCode})',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                Text(
                  AppStrings.of(context).text('tap_to_select_city'),
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: AppColors.teal,
                    fontSize: 11,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

String _flagForIso(String cc) => switch (cc.toUpperCase()) {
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
