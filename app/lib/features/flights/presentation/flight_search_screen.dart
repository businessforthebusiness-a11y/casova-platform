import 'package:flutter/material.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/network/backend_api_client.dart';
import '../../../core/settings/travel_market.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/offer_results_panel.dart';
import '../../../core/widgets/product_widgets.dart';

class FlightSearchScreen extends StatefulWidget {
  const FlightSearchScreen({
    required this.destination,
    required this.destinationKey,
    required this.marketCode,
    required this.currencyCode,
    required this.api,
    required this.onChooseDestination,
    super.key,
  });

  final String? destination;
  final String? destinationKey;
  final String marketCode;
  final String currencyCode;
  final TravelSearchApi api;
  final VoidCallback onChooseDestination;

  @override
  State<FlightSearchScreen> createState() => _FlightSearchScreenState();
}

class _FlightSearchScreenState extends State<FlightSearchScreen> {
  final _fromController = TextEditingController(text: 'London');
  final _toController = TextEditingController();
  DateTime? _departure;
  DateTime? _return;
  bool _roundTrip = true;
  int _travellers = 1;
  String _cabinClass = 'ECONOMY';
  bool _directOnly = false;
  bool _baggageRequired = false;
  bool _flexibleDates = false;
  bool _isSearching = false;
  ApiResponse? _searchResponse;
  bool _destinationEdited = false;

  @override
  void initState() {
    super.initState();
    _toController.text = widget.destination ?? '';
  }

  @override
  void didUpdateWidget(covariant FlightSearchScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_destinationEdited &&
        oldWidget.destinationKey != widget.destinationKey) {
      _toController.text = widget.destination ?? '';
      _searchResponse = null;
    }
  }

  @override
  void dispose() {
    _fromController.dispose();
    _toController.dispose();
    super.dispose();
  }

  Future<void> _pickDate({required bool isReturn}) async {
    final strings = AppStrings.of(context);
    final now = DateTime.now();
    final minDate = isReturn && _departure != null
        ? _departure!.add(const Duration(days: 1))
        : now;
    final initial = isReturn
        ? (_return ?? minDate.add(const Duration(days: 7)))
        : (_departure ?? now.add(const Duration(days: 7)));
    final date = await showDatePicker(
      context: context,
      initialDate: initial.isBefore(minDate) ? minDate : initial,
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
        if (_return != null && !_return!.isAfter(date)) _return = null;
      }
    });
  }

  void _swapRoute() {
    final from = _fromController.text;
    _fromController.text = _toController.text;
    _toController.text = from;
    _destinationEdited = true;
  }

  Future<void> _search() async {
    final strings = AppStrings.of(context);
    if (_fromController.text.trim().isEmpty ||
        _toController.text.trim().isEmpty) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(strings.text('route_missing'))));
      return;
    }
    if (_fromController.text.trim().toLowerCase() ==
        _toController.text.trim().toLowerCase()) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(strings.text('route_missing'))));
      return;
    }
    if (_departure == null || (_roundTrip && _return == null)) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(strings.text('dates_required'))));
      return;
    }
    var originCode = airportCodeForInput(_fromController.text, strings);
    var destinationCode = airportCodeForInput(_toController.text, strings);
    if (originCode == null && widget.api is BackendApiClient) {
      final res = await (widget.api as BackendApiClient)
          .searchPlaces(_fromController.text.trim());
      final first = (res.body['places'] as List?)?.firstOrNull;
      if (first is Map && first['primaryAirport'] is String) {
        originCode = first['primaryAirport'] as String;
      }
    }
    if (destinationCode == null && widget.api is BackendApiClient) {
      final res = await (widget.api as BackendApiClient)
          .searchPlaces(_toController.text.trim());
      final first = (res.body['places'] as List?)?.firstOrNull;
      if (first is Map && first['primaryAirport'] is String) {
        destinationCode = first['primaryAirport'] as String;
      }
    }
    if (!mounted) return;
    if (originCode == null || destinationCode == null) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(strings.text('airport_unknown'))));
      return;
    }

    setState(() {
      _isSearching = true;
      _searchResponse = null;
    });
    final response = await widget.api.searchFlights({
      'market': widget.marketCode,
      'origin': originCode,
      'destination': destinationCode,
      'departureDate': _dateForApi(_departure!),
      'tripType': _roundTrip ? 'ROUND_TRIP' : 'ONE_WAY',
      if (_roundTrip) 'returnDate': _dateForApi(_return!),
      'travellers': _travellers,
      'currency': widget.currencyCode,
      'cabinClass': _cabinClass,
      if (_directOnly) 'maxStops': 0,
      if (_baggageRequired) 'baggageRequired': true,
      if (_flexibleDates) 'flexibleDays': 3,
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

  bool _hasProviderStatuses(ApiResponse response) =>
      response.body['providers'] is List &&
      (response.body['providers'] as List).isNotEmpty;

  String _dateLabel(DateTime? date, String fallback) => date == null
      ? fallback
      : MaterialLocalizations.of(context).formatMediumDate(date);

  Widget _dateField(AppStrings strings, {required bool isReturn}) =>
      DestinationField(
        label: strings.text(isReturn ? 'return' : 'depart'),
        value: isReturn
            ? (_return == null ? null : _dateLabel(_return, ''))
            : (_departure == null ? null : _dateLabel(_departure, '')),
        hint: strings.text('choose_date'),
        icon: isReturn
            ? Icons.event_available_rounded
            : Icons.calendar_month_rounded,
        onTap: () => _pickDate(isReturn: isReturn),
      );

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final compactLayout = MediaQuery.sizeOf(context).width < 380;
    final apiClient =
        widget.api is BackendApiClient ? widget.api as BackendApiClient : null;

    return ScreenPadding(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ScreenHeading(
            title: strings.text('flights_title'),
            subtitle: strings.text('flights_subtitle'),
          ),
          const SizedBox(height: 14),
          if (_searchResponse == null)
            NoticeCard(
              title: strings.text('live_search_unavailable'),
              message: strings.text('live_search_detail'),
              icon: Icons.hub_outlined,
              color: AppColors.paleTeal,
            ),
          const SizedBox(height: 16),
          SurfaceCard(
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
                _CityInput(
                  controller: _fromController,
                  label: strings.text('from'),
                  hint: strings.text('origin_hint'),
                  icon: Icons.flight_takeoff_rounded,
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(
                    children: [
                      Expanded(
                        child: SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          child: Row(
                            children: ['CAI', 'SPX', 'DXB', 'RUH', 'JED', 'DOH', 'KWI', 'MCT', 'LHR', 'CDG', 'FCO', 'IST']
                                .map(
                                  (code) => Padding(
                                    padding: const EdgeInsetsDirectional.only(end: 6),
                                    child: ActionChip(
                                      label: Text(code),
                                      visualDensity: VisualDensity.compact,
                                      onPressed: () => setState(
                                        () => _toController.text = code,
                                      ),
                                    ),
                                  ),
                                )
                                .toList(),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      IconButton.filledTonal(
                        tooltip: strings.text('swap'),
                        onPressed: _swapRoute,
                        icon: const Icon(Icons.swap_vert_rounded),
                        style: IconButton.styleFrom(
                          backgroundColor: AppColors.paleTeal,
                        ),
                      ),
                    ],
                  ),
                ),
                _CityInput(
                  controller: _toController,
                  label: strings.text('to'),
                  hint: strings.text('destination_hint'),
                  icon: Icons.flight_land_rounded,
                  onChanged: (_) => _destinationEdited = true,
                ),
                const SizedBox(height: 14),
                if (compactLayout)
                  Column(
                    children: [
                      _dateField(strings, isReturn: false),
                      if (_roundTrip) ...[
                        const SizedBox(height: 9),
                        _dateField(strings, isReturn: true),
                      ],
                    ],
                  )
                else
                  Row(
                    children: [
                      Expanded(child: _dateField(strings, isReturn: false)),
                      if (_roundTrip) ...[
                        const SizedBox(width: 9),
                        Expanded(child: _dateField(strings, isReturn: true)),
                      ],
                    ],
                  ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.canvas,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: AppColors.line),
                  ),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.person_outline_rounded,
                        color: AppColors.teal,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          '${strings.text('travellers')} · ${strings.text('adult_count')}',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      ),
                      IconButton(
                        onPressed: _travellers > 1
                            ? () => setState(() => _travellers--)
                            : null,
                        icon: const Icon(Icons.remove_circle_outline_rounded),
                        visualDensity: VisualDensity.compact,
                      ),
                      Text(
                        '$_travellers',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      IconButton(
                        onPressed: _travellers < 9
                            ? () => setState(() => _travellers++)
                            : null,
                        icon: const Icon(Icons.add_circle_outline_rounded),
                        visualDensity: VisualDensity.compact,
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      for (final c in const [
                        ('ECONOMY', 'Economy'),
                        ('PREMIUM_ECONOMY', 'Premium'),
                        ('BUSINESS', 'Business'),
                      ])
                        Padding(
                          padding: const EdgeInsetsDirectional.only(end: 8),
                          child: ChoiceChip(
                            label: Text(c.$2),
                            selected: _cabinClass == c.$1,
                            onSelected: (_) => setState(() => _cabinClass = c.$1),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    FilterChip(
                      label: Text(strings.text('direct_only')),
                      selected: _directOnly,
                      onSelected: (v) => setState(() => _directOnly = v),
                    ),
                    FilterChip(
                      label: Text(strings.text('baggage_included')),
                      selected: _baggageRequired,
                      onSelected: (v) => setState(() => _baggageRequired = v),
                    ),
                    FilterChip(
                      label: Text(strings.text('flexible_dates')),
                      selected: _flexibleDates,
                      onSelected: (v) => setState(() => _flexibleDates = v),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                PrimaryActionButton(
                  label: _isSearching
                      ? strings.text('searching')
                      : strings.text('search_flights'),
                  icon: Icons.search_rounded,
                  onPressed: _isSearching ? null : _search,
                ),
              ],
            ),
          ),
          if (_searchResponse case final response?) ...[
            const SizedBox(height: 16),
            if (response.isSuccess)
              OfferResultsPanel(
                response: response,
                kind: OfferSearchKind.flight,
                api: apiClient,
              )
            else ...[
              NoticeCard(
                title:
                    response.code == 'FLIGHT_SUPPLIERS_NOT_CONFIGURED' ||
                        response.code == 'FLIGHT_SUPPLIERS_UNAVAILABLE'
                    ? strings.text('supplier_unavailable')
                    : strings.text('search_failed'),
                message: _responseMessage(strings, response),
                icon: Icons.info_outline_rounded,
                color: AppColors.paleAmber,
              ),
              if (_hasProviderStatuses(response)) ...[
                const SizedBox(height: 12),
                OfferResultsPanel(
                  response: response,
                  kind: OfferSearchKind.flight,
                  api: apiClient,
                ),
              ],
            ],
          ],
          const SizedBox(height: 14),
          SurfaceCard(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const IconTile(
                  icon: Icons.price_check_rounded,
                  background: AppColors.paleAmber,
                  foreground: AppColors.ink,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        strings.text('full_price'),
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 4),
                      Text(
                        strings.text('full_price_detail'),
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                    ],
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

class _CityInput extends StatelessWidget {
  const _CityInput({
    required this.controller,
    required this.label,
    required this.hint,
    required this.icon,
    this.onChanged,
  });

  final TextEditingController controller;
  final String label;
  final String hint;
  final IconData icon;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) => TextField(
    controller: controller,
    onChanged: onChanged,
    textCapitalization: TextCapitalization.words,
    decoration: InputDecoration(
      labelText: label,
      hintText: hint,
      prefixIcon: Icon(icon, color: AppColors.teal, size: 20),
      floatingLabelBehavior: FloatingLabelBehavior.always,
    ),
  );
}
