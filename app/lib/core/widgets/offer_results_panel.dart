import 'package:flutter/material.dart';

import '../../features/offers/offer_detail_screen.dart';
import '../localization/app_strings.dart';
import '../network/backend_api_client.dart';
import '../theme/app_theme.dart';
import 'motion_widgets.dart';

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
                  final name = _friendlySupplierName(
                    _string(provider['provider']),
                  );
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
            ...visible.asMap().entries.map(
              (entry) => AnimatedFadeSlide(
                delayMs: (entry.key * 35).clamp(0, 220),
                offsetY: 12,
                child: _OfferCard(
                  offer: entry.value,
                  kind: widget.kind,
                  currency: _string(body['currency']),
                  nights: body['nights'] is int ? body['nights'] as int : null,
                  showCoords: _showCoordsView,
                  onTap: widget.api == null
                      ? null
                      : () => Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => OfferDetailScreen(
                              offer: entry.value,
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
            ...visibleDirectory.take(25).toList().asMap().entries.map(
              (entry) => AnimatedFadeSlide(
                delayMs: (entry.key * 30).clamp(0, 220),
                offsetY: 12,
                child: _OfferCard(
                  offer: entry.value,
                  kind: widget.kind,
                  currency: _string(body['currency']),
                  nights: body['nights'] as int?,
                  showCoords: _showCoordsView,
                  onTap: widget.api == null
                      ? null
                      : () => Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => OfferDetailScreen(
                              offer: entry.value,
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
    final rawSource = _string(offer['supplier']);
    final source = _friendlySupplierName(rawSource);
    final priced = offer['pricingAvailable'] != false;
    final price = priced
        ? _money(offer['totalAmountMinor'], currency)
        : strings.text('compare_live_btn');
    final score = offer['valueScore'];
    final display = _map(offer['display']);
    final categoryTag = _string(display['categoryLabel']).isNotEmpty
        ? _string(display['categoryLabel'])
        : _string(display['badge']);
    return kind == OfferSearchKind.flight
        ? _FlightBoardingCard(
            offer: offer,
            currency: currency,
            sourceLabel: source,
            categoryTag: categoryTag,
            priced: priced,
            priceLabel: price,
            score: score,
            onTap: onTap,
          )
        : _StayShowcaseCard(
            offer: offer,
            currency: currency,
            sourceLabel: source,
            categoryTag: categoryTag,
            priced: priced,
            priceLabel: price,
            nights: nights,
            showCoords: showCoords,
            score: score,
            onTap: onTap,
          );
  }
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
              '${AppStrings.of(context).text('carriers_label')}: ${carriers.join(', ')}',
              style: theme.textTheme.bodySmall,
            ),
          ],
          if (budgetAirports.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              '${AppStrings.of(context).text('budget_hubs_label')}: ${budgetAirports.join(', ')}',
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

String _friendlySupplierName(String raw) => switch (raw) {
  'openstreetmap_directory' => 'Global Hospitality Index',
  'flight_meta_directory' => 'Global Flight Matrix',
  'crous_france_official' => 'CROUS Official France',
  'opendatahub_italy' => 'OpenDataHub Italy',
  'partner_listings' => 'Casova Partner Verified',
  _ => raw,
};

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

class _FlightBoardingCard extends StatelessWidget {
  const _FlightBoardingCard({
    required this.offer,
    required this.currency,
    required this.sourceLabel,
    required this.categoryTag,
    required this.priced,
    required this.priceLabel,
    required this.score,
    this.onTap,
  });

  final Map<String, dynamic> offer;
  final String currency;
  final String sourceLabel;
  final String categoryTag;
  final bool priced;
  final String priceLabel;
  final Object? score;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final theme = Theme.of(context);
    final segments = _maps(offer['segments']);
    final firstSeg = segments.isNotEmpty ? segments.first : const <String, dynamic>{};
    final lastSeg = segments.isNotEmpty ? segments.last : const <String, dynamic>{};
    final origIata = _string(firstSeg['origin']);
    final destIata = _string(lastSeg['destination']);
    final carrier = _flightCardTitle(offer);
    final display = _map(offer['display']);
    final distance = display['distanceKm'];
    final mins = offer['durationMinutes'];
    final stops = offer['stops'];
    final cabin = offer['cabinClass'];
    final baggage = offer['baggageSummary'];
    final scoreVal = score;
    final durationLabel = mins is num
        ? '${mins.toInt() ~/ 60}h ${(mins.toInt() % 60).toString().padLeft(2, '0')}m'
        : '—';
    final stopsLabel = stops is num
        ? (stops.toInt() == 0
            ? strings.text('direct_flight_tag')
            : '${stops.toInt()} ${strings.text('stops')}')
        : '';

    return Container(
      margin: const EdgeInsets.symmetric(vertical: 7),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.line),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0B0F172A),
            blurRadius: 14,
            offset: Offset(0, 6),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Color(0xFF0F766E), Color(0xFF0369A1)],
                        ),
                        borderRadius: BorderRadius.circular(11),
                      ),
                      child: const Icon(
                        Icons.airlines_rounded,
                        color: Colors.white,
                        size: 20,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            carrier,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          Text(
                            sourceLabel,
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: AppColors.mutedInk,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (categoryTag.isNotEmpty)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 5,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.paleTeal,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          categoryTag,
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: AppColors.teal,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                  ],
                ),
                if (origIata.isNotEmpty && destIata.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 12,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.canvas,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppColors.line),
                    ),
                    child: Row(
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              origIata,
                              style: theme.textTheme.headlineSmall?.copyWith(
                                fontWeight: FontWeight.w900,
                                letterSpacing: 1,
                              ),
                            ),
                            if (distance is num)
                              Text(
                                '${distance.toInt()} km',
                                style: theme.textTheme.labelSmall?.copyWith(
                                  color: AppColors.mutedInk,
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            children: [
                              Text(
                                durationLabel,
                                style: theme.textTheme.labelSmall?.copyWith(
                                  color: AppColors.teal,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Row(
                                children: [
                                  Container(
                                    width: 7,
                                    height: 7,
                                    decoration: const BoxDecoration(
                                      color: AppColors.teal,
                                      shape: BoxShape.circle,
                                    ),
                                  ),
                                  const Expanded(
                                    child: Divider(
                                      color: AppColors.teal,
                                      thickness: 1.5,
                                    ),
                                  ),
                                  const Padding(
                                    padding: EdgeInsets.symmetric(horizontal: 6),
                                    child: Icon(
                                      Icons.flight_rounded,
                                      size: 18,
                                      color: AppColors.teal,
                                    ),
                                  ),
                                  const Expanded(
                                    child: Divider(
                                      color: AppColors.teal,
                                      thickness: 1.5,
                                    ),
                                  ),
                                  const Icon(
                                    Icons.location_on_rounded,
                                    size: 14,
                                    color: AppColors.emerald,
                                  ),
                                ],
                              ),
                              if (stopsLabel.isNotEmpty) ...[
                                const SizedBox(height: 4),
                                Text(
                                  stopsLabel,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: theme.textTheme.labelSmall?.copyWith(
                                    color: AppColors.mutedInk,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(width: 10),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              destIata,
                              style: theme.textTheme.headlineSmall?.copyWith(
                                fontWeight: FontWeight.w900,
                                letterSpacing: 1,
                              ),
                            ),
                            if (cabin is String && cabin.isNotEmpty)
                              Text(
                                _humanize(cabin),
                                style: theme.textTheme.labelSmall?.copyWith(
                                  color: AppColors.mutedInk,
                                ),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    if (baggage is String && baggage.isNotEmpty)
                      _MetaPill(
                        icon: Icons.luggage_rounded,
                        label: baggage,
                      ),
                    if (offer['cancellable'] == true)
                      _MetaPill(
                        icon: Icons.verified_rounded,
                        label: strings.text('cancellable'),
                        color: AppColors.paleEmerald,
                        textColor: AppColors.emerald,
                      ),
                    if (scoreVal is num && priced)
                      _MetaPill(
                        icon: Icons.auto_awesome_rounded,
                        label: '${scoreVal.toInt()}/100',
                      ),
                  ],
                ),
                const SizedBox(height: 12),
                const Divider(height: 1),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            priced
                                ? priceLabel
                                : strings.text('official_portal'),
                            style: theme.textTheme.titleMedium?.copyWith(
                              color: priced ? AppColors.emerald : AppColors.ink,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          if (priced)
                            Text(
                              strings.text('from_night_or_total') ==
                                      'from_night_or_total'
                                  ? currency
                                  : strings.text('from_night_or_total'),
                              style: theme.textTheme.labelSmall?.copyWith(
                                color: AppColors.mutedInk,
                              ),
                            ),
                        ],
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: priced ? AppColors.ink : AppColors.paleTeal,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            priced
                                ? strings.text('book_in_app')
                                : strings.text('compare_live_btn'),
                            style: theme.textTheme.labelMedium?.copyWith(
                              color: priced ? Colors.white : AppColors.teal,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(width: 4),
                          Icon(
                            Icons.arrow_forward_rounded,
                            size: 16,
                            color: priced ? Colors.white : AppColors.teal,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _StayShowcaseCard extends StatelessWidget {
  const _StayShowcaseCard({
    required this.offer,
    required this.currency,
    required this.sourceLabel,
    required this.categoryTag,
    required this.priced,
    required this.priceLabel,
    required this.score,
    this.nights,
    this.showCoords = false,
    this.onTap,
  });

  final Map<String, dynamic> offer;
  final String currency;
  final String sourceLabel;
  final String categoryTag;
  final bool priced;
  final String priceLabel;
  final Object? score;
  final int? nights;
  final bool showCoords;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final theme = Theme.of(context);
    final name = _string(offer['propertyName']);
    final area = _string(offer['area']);
    final address = _string(offer['address']);
    final roomDesc = _string(offer['roomDescription']);
    final stars = offer['stars'];
    final rating = offer['rating'];
    final scoreVal = score;
    final distCenter = offer['distanceToCenterKm'];
    final distUni = offer['distanceToUniversityKm'];
    final photos = (offer['photos'] as List?)
            ?.whereType<String>()
            .where((u) => u.startsWith('http'))
            .toList(growable: false) ??
        const <String>[];
    final amenities = (offer['amenities'] as List?)
            ?.whereType<String>()
            .take(4)
            .toList(growable: false) ??
        const <String>[];

    final distanceParts = <String>[
      if (area.isNotEmpty) area,
      if (distCenter is num)
        '${distCenter.toStringAsFixed(1)} ${strings.text('km_from_center')}',
      if (distUni is num)
        '${distUni.toStringAsFixed(1)} km ${strings.text('university_label')}',
    ];

    return Container(
      margin: const EdgeInsets.symmetric(vertical: 8),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.line),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0D0F172A),
            blurRadius: 16,
            offset: Offset(0, 6),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onTap,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ClipRRect(
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(19),
                ),
                child: SizedBox(
                  height: 162,
                  width: double.infinity,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      if (photos.isNotEmpty)
                        Image.network(
                          photos.first,
                          fit: BoxFit.cover,
                          frameBuilder: (ctx, child, frame, wasSync) {
                            if (wasSync || frame != null) return child;
                            return _StayGradientPlaceholder(
                              title: name,
                              category: categoryTag,
                            );
                          },
                          errorBuilder: (_, _, _) =>
                              _StayGradientPlaceholder(
                            title: name,
                            category: categoryTag,
                          ),
                        )
                      else
                        _StayGradientPlaceholder(
                          title: name,
                          category: categoryTag,
                        ),
                      const DecoratedBox(
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                            colors: [
                              Color(0x660F172A),
                              Color(0x000F172A),
                              Color(0x990F172A),
                            ],
                          ),
                        ),
                      ),
                      PositionedDirectional(
                        top: 12,
                        start: 12,
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 5,
                          ),
                          decoration: BoxDecoration(
                            color: const Color(0xCC0F172A),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            categoryTag.isNotEmpty
                                ? categoryTag
                                : strings.text('verified_property_tag'),
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ),
                      if (stars is num || rating is num)
                        PositionedDirectional(
                          top: 12,
                          end: 12,
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 9,
                              vertical: 5,
                            ),
                            decoration: BoxDecoration(
                              color: AppColors.amber,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(
                                  Icons.star_rounded,
                                  size: 14,
                                  color: Colors.white,
                                ),
                                const SizedBox(width: 3),
                                Text(
                                  stars is num
                                      ? stars.toStringAsFixed(0)
                                      : '$rating',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      PositionedDirectional(
                        bottom: 10,
                        start: 12,
                        end: 12,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Flexible(
                              child: Text(
                                sourceLabel,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                            if (priced)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: AppColors.emerald,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  priceLabel,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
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
              Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      name,
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    if (distanceParts.isNotEmpty) ...[
                      const SizedBox(height: 5),
                      Row(
                        children: [
                          const Icon(
                            Icons.location_on_rounded,
                            size: 15,
                            color: AppColors.teal,
                          ),
                          const SizedBox(width: 4),
                          Expanded(
                            child: Text(
                              distanceParts.join(' · '),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: AppColors.mutedInk,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                    if (roomDesc.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(
                        roomDesc,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall,
                      ),
                    ] else if (address.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(
                        address,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                    if (amenities.isNotEmpty || offer['billsIncluded'] == true) ...[
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          if (offer['billsIncluded'] == true)
                            _MetaPill(
                              icon: Icons.bolt_rounded,
                              label: strings.text('bills_included'),
                              color: AppColors.paleEmerald,
                              textColor: AppColors.emerald,
                            ),
                          for (final item in amenities)
                            _MetaPill(
                              icon: Icons.check_circle_outline_rounded,
                              label: _humanize(item),
                            ),
                        ],
                      ),
                    ],
                    const SizedBox(height: 12),
                    const Divider(height: 1),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              if (offer['monthlyRentMinor'] != null)
                                Text(
                                  '${_money(offer['monthlyRentMinor'], currency)} / ${strings.text('monthly_rent')}',
                                  style: theme.textTheme.titleSmall?.copyWith(
                                    color: AppColors.emerald,
                                    fontWeight: FontWeight.w800,
                                  ),
                                )
                              else
                                Text(
                                  priced
                                      ? '$priceLabel${nights != null ? ' ($nights ${strings.text('nights')})' : ''}'
                                      : (showCoords &&
                                              offer['lat'] != null &&
                                              offer['lon'] != null
                                          ? 'GPS ${(offer['lat'] as num).toStringAsFixed(3)}, ${(offer['lon'] as num).toStringAsFixed(3)}'
                                          : strings.text('verified_property_tag')),
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: priced
                                        ? AppColors.emerald
                                        : AppColors.teal,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              if (scoreVal is num && priced)
                                Text(
                                  '${strings.text('value_score')}: ${scoreVal.toInt()}/100',
                                  style: theme.textTheme.labelSmall,
                                ),
                            ],
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 8,
                          ),
                          decoration: BoxDecoration(
                            color: priced ? AppColors.ink : AppColors.paleTeal,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                priced
                                    ? strings.text('book_in_app')
                                    : strings.text('compare_live_btn'),
                                style: theme.textTheme.labelMedium?.copyWith(
                                  color: priced ? Colors.white : AppColors.teal,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(width: 4),
                              Icon(
                                Icons.arrow_forward_rounded,
                                size: 16,
                                color: priced ? Colors.white : AppColors.teal,
                              ),
                            ],
                          ),
                        ),
                      ],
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

class _StayGradientPlaceholder extends StatelessWidget {
  const _StayGradientPlaceholder({
    required this.title,
    required this.category,
  });

  final String title;
  final String category;

  @override
  Widget build(BuildContext context) {
    final hash = title.hashCode.abs();
    final palettes = const [
      [Color(0xFF0F766E), Color(0xFF0E7490)],
      [Color(0xFF1E3A8A), Color(0xFF0F766E)],
      [Color(0xFF115E59), Color(0xFF334155)],
      [Color(0xFF0F172A), Color(0xFF0F766E)],
    ];
    final colors = palettes[hash % palettes.length];
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: colors,
        ),
      ),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(
              Icons.apartment_rounded,
              size: 46,
              color: Color(0x99FFFFFF),
            ),
            if (category.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(
                category,
                style: const TextStyle(
                  color: Color(0xCCFFFFFF),
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _MetaPill extends StatelessWidget {
  const _MetaPill({
    required this.icon,
    required this.label,
    this.color = AppColors.canvas,
    this.textColor = AppColors.ink,
  });

  final IconData icon;
  final String label;
  final Color color;
  final Color textColor;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
    decoration: BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(10),
      border: Border.all(color: AppColors.line),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 13, color: textColor),
        const SizedBox(width: 5),
        Flexible(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: textColor,
            ),
          ),
        ),
      ],
    ),
  );
}
