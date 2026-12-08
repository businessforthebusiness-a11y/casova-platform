import 'package:flutter/material.dart';

import '../../features/offers/offer_detail_screen.dart';
import '../localization/app_strings.dart';
import '../network/backend_api_client.dart';
import '../theme/app_theme.dart';

enum OfferSearchKind { flight, stay }

class OfferResultsPanel extends StatefulWidget {
  const OfferResultsPanel({
    required this.response,
    required this.kind,
    this.api,
    this.citySlug,
    this.checkIn,
    this.checkOut,
    super.key,
  });

  final ApiResponse response;
  final OfferSearchKind kind;
  final BackendApiClient? api;
  final String? citySlug;
  final String? checkIn;
  final String? checkOut;

  @override
  State<OfferResultsPanel> createState() => _OfferResultsPanelState();
}

class _OfferResultsPanelState extends State<OfferResultsPanel> {
  String _category = 'cheapest';
  bool _showCoordsView = false;

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final body = widget.response.body;
    final offers = _maps(body['offers']);
    final directoryOffers = _maps(body['directoryOffers']);
    final rankings = _map(body['rankings']);
    final directoryRankings = _map(body['directoryRankings']);
    final routeIntel = _map(body['routeIntelligence']);
    final providers = _maps(body['providers']);
    final rankedIds =
        (rankings[_category] as List?)?.whereType<String>().toList(
          growable: false,
        ) ??
        const <String>[];
    final byId = {for (final offer in offers) _string(offer['id']): offer};
    final visible = rankedIds
        .map((id) => byId[id])
        .whereType<Map<String, dynamic>>()
        .toList(growable: false);

    final dirRankedIds =
        (directoryRankings[_category] as List?)?.whereType<String>().toList(
          growable: false,
        ) ??
        const <String>[];
    final dirById = {
      for (final offer in directoryOffers) _string(offer['id']): offer,
    };
    final visibleDirectory = dirRankedIds.isNotEmpty
        ? dirRankedIds
              .map((id) => dirById[id])
              .whereType<Map<String, dynamic>>()
              .toList(growable: false)
        : directoryOffers;

    final categories = <(String, String)>[
      ('cheapest', strings.text('category_cheapest')),
      ('bestValue', strings.text('category_best_value')),
      ('goodDeals', strings.text('category_good_deals')),
      ('premium', strings.text('category_premium')),
      ('highestPriced', strings.text('category_highest_price')),
    ];
    final showTierBar = offers.isNotEmpty || directoryOffers.isNotEmpty;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (body['partial'] == true) ...[
          _StatusBanner(message: strings.text('partial_results')),
          const SizedBox(height: 10),
        ],
        if (providers.isNotEmpty) ...[
          Text(
            strings.text('sources_checked'),
            style: Theme.of(context).textTheme.titleSmall,
          ),
          const SizedBox(height: 7),
          Wrap(
            spacing: 7,
            runSpacing: 7,
            children: providers
                .map((provider) {
                  final name = _string(provider['provider']);
                  final count = provider['offerCount'];
                  final state = _string(provider['state']);
                  final ok = state == 'SUCCESS' || state == 'NO_OFFERS';
                  return Chip(
                    avatar: Icon(
                      ok ? Icons.check_circle_outline : Icons.info_outline,
                      size: 16,
                      color: ok ? AppColors.teal : AppColors.mutedInk,
                    ),
                    label: Text('$name · ${count ?? 0}'),
                    visualDensity: VisualDensity.compact,
                  );
                })
                .toList(growable: false),
          ),
          const SizedBox(height: 14),
        ],
        if (widget.kind == OfferSearchKind.flight && routeIntel.isNotEmpty) ...[
          _RouteIntelligenceBanner(intel: routeIntel),
          const SizedBox(height: 12),
        ],
        if (showTierBar) ...[
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: categories
                  .map((category) {
                    return Padding(
                      padding: const EdgeInsetsDirectional.only(end: 8),
                      child: ChoiceChip(
                        label: Text(category.$2),
                        selected: _category == category.$1,
                        onSelected: (_) =>
                            setState(() => _category = category.$1),
                      ),
                    );
                  })
                  .toList(growable: false),
            ),
          ),
          const SizedBox(height: 10),
        ],
        if (offers.isNotEmpty) ...[
          Row(
            children: [
              Expanded(
                child: Text(
                  '${strings.text('compare_offers')} (${offers.length})',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              if (widget.kind == OfferSearchKind.stay)
                SegmentedButton<bool>(
                  segments: [
                    ButtonSegment(
                      value: false,
                      label: Text(strings.text('list_view')),
                    ),
                    ButtonSegment(
                      value: true,
                      label: Text(strings.text('map_view')),
                    ),
                  ],
                  selected: {_showCoordsView},
                  onSelectionChanged: (val) =>
                      setState(() => _showCoordsView = val.first),
                  showSelectedIcon: false,
                ),
            ],
          ),
          const SizedBox(height: 8),
          if (visible.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Text(strings.text('no_offers_in_category')),
            )
          else
            ...visible.map(
              (offer) => _OfferCard(
                offer: offer,
                kind: widget.kind,
                currency: _string(body['currency']),
                nights: body['nights'] is int ? body['nights'] as int : null,
                showCoords: _showCoordsView,
                onTap: widget.api == null
                    ? null
                    : () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => OfferDetailScreen(
                            offer: offer,
                            kind: widget.kind == OfferSearchKind.flight
                                ? OfferDetailKind.flight
                                : OfferDetailKind.stay,
                            currency: _string(body['currency']),
                            api: widget.api!,
                            nights: body['nights'] as int?,
                            citySlug: widget.citySlug,
                            checkIn: widget.checkIn,
                            checkOut: widget.checkOut,
                          ),
                        ),
                      ),
              ),
            ),
        ] else if (directoryOffers.isEmpty)
          _StatusBanner(message: strings.text('no_live_offers')),
        if (directoryOffers.isNotEmpty) ...[
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: Text(
                  '${strings.text('directory_title')} (${visibleDirectory.length}/${directoryOffers.length})',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              if (offers.isEmpty && widget.kind == OfferSearchKind.stay)
                SegmentedButton<bool>(
                  segments: [
                    ButtonSegment(
                      value: false,
                      label: Text(strings.text('list_view')),
                    ),
                    ButtonSegment(
                      value: true,
                      label: Text(strings.text('map_view')),
                    ),
                  ],
                  selected: {_showCoordsView},
                  onSelectionChanged: (val) =>
                      setState(() => _showCoordsView = val.first),
                  showSelectedIcon: false,
                ),
            ],
          ),
          const SizedBox(height: 8),
          if (visibleDirectory.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Text(strings.text('no_offers_in_category')),
            )
          else
            ...visibleDirectory.take(25).map(
              (offer) => _OfferCard(
              offer: offer,
              kind: widget.kind,
              currency: _string(body['currency']),
              nights: body['nights'] as int?,
              showCoords: _showCoordsView,
              onTap: widget.api == null
                  ? null
                  : () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => OfferDetailScreen(
                          offer: offer,
                          kind: widget.kind == OfferSearchKind.flight
                              ? OfferDetailKind.flight
                              : OfferDetailKind.stay,
                          currency: _string(body['currency']),
                          api: widget.api!,
                          nights: body['nights'] as int?,
                          citySlug: widget.citySlug,
                          checkIn: widget.checkIn,
                          checkOut: widget.checkOut,
                        ),
                      ),
                    ),
            ),
          ),
        ],
      ],
    );
  }
}

class _OfferCard extends StatelessWidget {
  const _OfferCard({
    required this.offer,
    required this.kind,
    required this.currency,
    this.nights,
    this.showCoords = false,
    this.onTap,
  });

  final Map<String, dynamic> offer;
  final OfferSearchKind kind;
  final String currency;
  final int? nights;
  final bool showCoords;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final theme = Theme.of(context);
    final source = _string(offer['supplier']);
    final priced = offer['pricingAvailable'] != false;
    final price = priced
        ? _money(offer['totalAmountMinor'], currency)
        : 'Rate on site';
    final score = offer['valueScore'];
    final display = _map(offer['display']);
    final categoryTag = _string(display['categoryLabel']).isNotEmpty
        ? _string(display['categoryLabel'])
        : _string(display['badge']);
    final details = kind == OfferSearchKind.flight
        ? _flightDetails(offer, strings)
        : _stayDetails(offer, strings, nights, showCoords);

    return Card(
      margin: const EdgeInsets.symmetric(vertical: 6),
      elevation: 0,
      color: theme.colorScheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(color: theme.colorScheme.outlineVariant),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(15),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Text(
                      kind == OfferSearchKind.flight
                          ? _flightCardTitle(offer)
                          : _string(offer['propertyName']),
                      style: theme.textTheme.titleMedium,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Text(
                    price,
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w800,
                      color: priced ? AppColors.teal : AppColors.mutedInk,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 6,
                runSpacing: 4,
                children: [
                  Text(
                    '${strings.text('source_label')}: $source',
                    style: theme.textTheme.bodySmall,
                  ),
                  if (categoryTag.isNotEmpty)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.paleTeal,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        categoryTag,
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: AppColors.teal,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  if (offer['savingsPercentVsMedian'] is num)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.paleEmerald,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '-${offer['savingsPercentVsMedian']}% vs avg',
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: AppColors.emerald,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    )
                  else if (offer['dealLabel'] == 'PREMIUM_TIER')
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.paleAmber,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        'Premium tier',
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: AppColors.ink,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  if (offer['monthlyRentMinor'] != null)
                    Text(
                      '· ${_money(offer['monthlyRentMinor'], currency)}/mo',
                      style: theme.textTheme.bodySmall?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: AppColors.ink,
                      ),
                    ),
                ],
              ),
              if (details.isNotEmpty) ...[
                const SizedBox(height: 8),
                ...details.map(
                  (detail) => Padding(
                    padding: const EdgeInsets.only(bottom: 3),
                    child: Text(detail, style: theme.textTheme.bodyMedium),
                  ),
                ),
              ],
              if (score is num && priced) ...[
                const SizedBox(height: 6),
                Text(
                  '${strings.text('value_score')}: ${score.toInt()}/100',
                  style: theme.textTheme.labelMedium,
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

List<String> _flightDetails(Map<String, dynamic> offer, AppStrings strings) {
  final details = <String>[];
  final segments = _maps(offer['segments']);
  for (final segment in segments.take(4)) {
    final route =
        '${_string(segment['origin'])} → ${_string(segment['destination'])}';
    final carrier = _string(segment['marketingCarrier']);
    final number = _string(segment['flightNumber']);
    details.add(
      [route, carrier, number].where((part) => part.isNotEmpty).join(' · '),
    );
  }
  final stops = offer['stops'];
  if (stops is num) details.add('${stops.toInt()} ${strings.text('stops')}');
  final cabin = offer['cabinClass'];
  if (cabin is String && cabin.isNotEmpty) {
    details.add('${strings.text('cabin')}: ${_humanize(cabin)}');
  }
  final duration = offer['durationMinutes'];
  if (duration is num) {
    details.add('${strings.text('duration')}: ${duration.toInt()} min');
  }
  final baggage = offer['baggageSummary'];
  if (baggage is String && baggage.isNotEmpty) {
    details.add('${strings.text('baggage')}: $baggage');
  }
  if (offer['cancellable'] == true) {
    details.add(strings.text('cancellable'));
  }
  return details;
}

List<String> _stayDetails(
  Map<String, dynamic> offer,
  AppStrings strings,
  int? nights,
  bool showCoords,
) {
  final details = <String>[];
  final area = offer['area'];
  if (area is String && area.isNotEmpty) details.add(area);
  if (showCoords && offer['lat'] != null && offer['lon'] != null) {
    details.add('GPS: ${offer['lat']}, ${offer['lon']}');
  }
  if (offer['distanceToUniversityKm'] != null) {
    details.add('Campus: ${offer['distanceToUniversityKm']} km');
  } else if (offer['distanceToCenterKm'] != null) {
    details.add('Center: ${offer['distanceToCenterKm']} km');
  }
  if (nights != null && offer['monthlyRentMinor'] == null) {
    details.add('$nights ${strings.text('nights')}');
  }
  final rating = offer['rating'];
  if (rating is num) {
    details.add('${strings.text('rating')}: ${rating.toStringAsFixed(1)}/10');
  }
  final room = offer['roomDescription'];
  if (room is String && room.isNotEmpty) details.add(room);
  if (offer['billsIncluded'] == true) {
    details.add(strings.text('bills_included'));
  }
  return details;
}

class _StatusBanner extends StatelessWidget {
  const _StatusBanner({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: Theme.of(context).colorScheme.secondaryContainer,
      borderRadius: BorderRadius.circular(14),
    ),
    child: Text(message),
  );
}

class _RouteIntelligenceBanner extends StatelessWidget {
  const _RouteIntelligenceBanner({required this.intel});

  final Map<String, dynamic> intel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final orig = _string(intel['origin']);
    final dest = _string(intel['destination']);
    final origCity = _string(intel['originCity']);
    final destCity = _string(intel['destinationCity']);
    final distance = intel['distanceKm'];
    final mins = intel['estimatedDirectMinutes'];
    final co2 = intel['co2EstimateKg'];
    final tip = _string(intel['tip']);
    final carriers = (intel['recommendedCarriers'] as List?)
            ?.whereType<String>()
            .toList() ??
        const <String>[];
    final budgetAirports = (intel['budgetAirports'] as List?)
            ?.whereType<String>()
            .toList() ??
        const <String>[];

    final metrics = <String>[
      if (distance is num) '${distance.toInt()} km',
      if (mins is num) '~${(mins.toInt() ~/ 60)}h ${(mins.toInt() % 60)}m',
      if (co2 is num) '~${co2.toInt()} kg CO₂',
    ].join(' · ');

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.paleTeal,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.flight_takeoff_rounded, size: 18, color: AppColors.teal),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  '${origCity.isNotEmpty ? origCity : orig} ($orig) → ${destCity.isNotEmpty ? destCity : dest} ($dest)',
                  style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                ),
              ),
              if (metrics.isNotEmpty)
                Text(
                  metrics,
                  style: theme.textTheme.labelSmall?.copyWith(color: AppColors.teal),
                ),
            ],
          ),
          if (carriers.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              'Carriers: ${carriers.join(', ')}',
              style: theme.textTheme.bodySmall,
            ),
          ],
          if (budgetAirports.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              'Budget hub options: ${budgetAirports.join(', ')}',
              style: theme.textTheme.bodySmall?.copyWith(
                color: AppColors.emerald,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
          if (tip.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(tip, style: theme.textTheme.bodySmall),
          ],
        ],
      ),
    );
  }
}

List<Map<String, dynamic>> _maps(Object? value) => value is List
    ? value
          .whereType<Map>()
          .map((item) => Map<String, dynamic>.from(item))
          .toList()
    : const <Map<String, dynamic>>[];

Map<String, dynamic> _map(Object? value) =>
    value is Map ? Map<String, dynamic>.from(value) : const {};

String _string(Object? value) => value is String ? value : '';

String _flightCardTitle(Map<String, dynamic> offer) {
  final display = offer['display'];
  if (display is Map && display['airline'] is String) {
    final airline = (display['airline'] as String).trim();
    if (airline.isNotEmpty) return airline;
  }
  return _string(offer['supplier']);
}

String _humanize(String value) => value
    .toLowerCase()
    .split('_')
    .map(
      (part) =>
          part.isEmpty ? part : '${part[0].toUpperCase()}${part.substring(1)}',
    )
    .join(' ');

String _money(Object? minorValue, String currency) {
  final minor = BigInt.tryParse('$minorValue');
  if (minor == null || currency.isEmpty) return '—';
  final negative = minor.isNegative;
  final absolute = minor.abs();
  final major = absolute ~/ BigInt.from(100);
  final fraction = (absolute % BigInt.from(100)).toString().padLeft(2, '0');
  return '${negative ? '-' : ''}$currency $major.$fraction';
}
