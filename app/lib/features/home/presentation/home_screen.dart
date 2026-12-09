import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/network/backend_api_client.dart';
import '../../../core/settings/travel_market.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/motion_widgets.dart';
import '../../../core/widgets/product_widgets.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({
    required this.destination,
    required this.destinationKey,
    required this.marketCode,
    required this.universityName,
    required this.completedChecklistIds,
    required this.isSignedIn,
    required this.api,
    required this.onChooseDestination,
    required this.onChooseMarket,
    required this.onSelectUniversity,
    required this.onToggleChecklist,
    required this.onNavigate,
    super.key,
  });

  final String? destination;
  final String? destinationKey;
  final String marketCode;
  final String? universityName;
  final List<String> completedChecklistIds;
  final bool isSignedIn;
  final BackendApiClient api;
  final VoidCallback onChooseDestination;
  final VoidCallback onChooseMarket;
  final void Function(String name, double? lat, double? lon) onSelectUniversity;
  final ValueChanged<String> onToggleChecklist;
  final ValueChanged<int> onNavigate;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  Map<String, dynamic>? _weather;
  Map<String, dynamic>? _fx;

  @override
  void initState() {
    super.initState();
    unawaited(_loadLiveContext());
  }

  @override
  void didUpdateWidget(covariant HomeScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.destinationKey != widget.destinationKey ||
        oldWidget.marketCode != widget.marketCode) {
      unawaited(_loadLiveContext());
    }
  }

  Future<void> _loadLiveContext() async {
    final fxRes = await widget.api.fxRates();
    if (!mounted) return;
    if (fxRes.isSuccess && fxRes.body['snapshot'] is Map) {
      setState(() {
        _fx = Map<String, dynamic>.from(fxRes.body['snapshot'] as Map);
      });
    }

    final city = widget.destinationKey;
    if (city != null) {
      final wRes = await widget.api.weather(city);
      if (!mounted) return;
      if (wRes.isSuccess) {
        setState(() => _weather = wRes.body);
      }
    } else if (_weather != null) {
      setState(() => _weather = null);
    }
  }

  Future<void> _pickUniversity(AppStrings strings) async {
    final res = await widget.api.universities(
      market: widget.marketCode,
      city: widget.destinationKey,
    );
    if (!mounted) return;
    final unis = (res.body['universities'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        const <Map<String, dynamic>>[];

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => SafeArea(
        child: Container(
          constraints: const BoxConstraints(maxHeight: 460),
          padding: const EdgeInsets.fromLTRB(22, 16, 22, 20),
          decoration: const BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                strings.text('university_label'),
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 12),
              if (unis.isEmpty)
                const Text('No universities returned right now.')
              else
                Expanded(
                  child: ListView.separated(
                    itemCount: unis.length,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (context, idx) {
                      final u = unis[idx];
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(
                          Icons.school_rounded,
                          color: AppColors.teal,
                        ),
                        title: Text('${u['name'] ?? ''}'),
                        subtitle: Text('${u['city'] ?? ''}'),
                        onTap: () {
                          Navigator.of(context).pop();
                          widget.onSelectUniversity(
                            '${u['name']}',
                            (u['lat'] as num?)?.toDouble(),
                            (u['lon'] as num?)?.toDouble(),
                          );
                        },
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final fxUsd = (_fx?['rates'] as Map?)?['USD'];
    final fxEgp = (_fx?['rates'] as Map?)?['EGP'];
    final fxAed = (_fx?['rates'] as Map?)?['AED'];
    final fxGbp = (_fx?['rates'] as Map?)?['GBP'];
    final tempC = _weather?['temperatureC'];

    return ScreenPadding(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AnimatedFadeSlide(
            child: Row(
              children: [
                Container(
                  height: 46,
                  width: 46,
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [AppColors.ink, AppColors.teal],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: const Icon(
                    Icons.explore_rounded,
                    color: AppColors.amber,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        strings.text('brand_name'),
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      Text(
                        widget.isSignedIn
                            ? strings.text('signed_in')
                            : strings.text('guest'),
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                    ],
                  ),
                ),
                IconButton.filledTonal(
                  tooltip: strings.text('tab_account'),
                  onPressed: () => widget.onNavigate(4),
                  icon: const Icon(Icons.person_outline_rounded),
                  style: IconButton.styleFrom(backgroundColor: AppColors.surface),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          AnimatedFadeSlide(
            delayMs: 60,
            child: HeroHeaderBanner(
              badge: '🌍 WORLDWIDE · EGYPT · GULF · EUROPE',
              title: strings.text('welcome'),
              subtitle: strings.text('welcome_subtitle'),
              bottom: Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: () => widget.onNavigate(1),
                      icon: const Icon(Icons.flight_takeoff_rounded, size: 18),
                      label: Text(strings.text('tab_flights')),
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: AppColors.ink,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: () => widget.onNavigate(2),
                      icon: const Icon(Icons.hotel_rounded, size: 18),
                      label: Text(strings.text('tab_housing')),
                      style: FilledButton.styleFrom(
                        backgroundColor: AppColors.amber,
                        foregroundColor: AppColors.ink,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          if (fxEgp != null || fxGbp != null || tempC != null) ...[
            AnimatedFadeSlide(
              delayMs: 110,
              child: Row(
                children: [
                  if (tempC != null)
                    Expanded(
                      child: SurfaceCard(
                        padding: const EdgeInsets.all(14),
                        child: Row(
                          children: [
                            const Icon(
                              Icons.wb_sunny_outlined,
                              color: AppColors.coral,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    strings.text('weather_now'),
                                    style: Theme.of(context).textTheme.bodySmall,
                                  ),
                                  Text(
                                    '$tempC °C',
                                    style: Theme.of(context).textTheme.titleMedium,
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  if (tempC != null && (fxEgp != null || fxGbp != null))
                    const SizedBox(width: 10),
                  if (fxEgp != null || fxGbp != null)
                    Expanded(
                      child: SurfaceCard(
                        padding: const EdgeInsets.all(14),
                        child: Row(
                          children: [
                            const Icon(
                              Icons.currency_exchange,
                              color: AppColors.teal,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Live Global FX',
                                    style: Theme.of(context).textTheme.bodySmall,
                                  ),
                                  Text(
                                    fxEgp != null && fxAed != null
                                        ? '1 EUR = $fxEgp EGP · $fxAed AED'
                                        : '1 EUR = ${fxUsd ?? fxGbp}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: Theme.of(context).textTheme.titleSmall,
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 16),
          ],
          SectionHeading(
            title: strings.text('choose_destination'),
            trailing: TextButton.icon(
              onPressed: widget.onChooseMarket,
              icon: const Icon(Icons.public_rounded, size: 18),
              label: Text(TravelMarket.fromCode(widget.marketCode).label(strings)),
            ),
          ),
          const SizedBox(height: 10),
          SurfaceCard(
            onTap: widget.onChooseDestination,
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                const IconTile(
                  icon: Icons.location_city_rounded,
                  background: AppColors.paleAmber,
                  foreground: AppColors.ink,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        widget.destination ?? strings.text('destination_prompt'),
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 3),
                      Text(
                        widget.destination == null
                            ? strings.text('choose_city')
                            : strings.text('change'),
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                    ],
                  ),
                ),
                const Icon(Icons.arrow_forward_rounded, color: AppColors.teal),
              ],
            ),
          ),
          const SizedBox(height: 10),
          SurfaceCard(
            onTap: () => _pickUniversity(strings),
            padding: const EdgeInsets.all(15),
            child: Row(
              children: [
                const IconTile(
                  icon: Icons.school_rounded,
                  background: AppColors.paleTeal,
                  foreground: AppColors.teal,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Text(
                    widget.universityName ?? strings.text('choose_university'),
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                const Icon(Icons.expand_more_rounded, color: AppColors.mutedInk),
              ],
            ),
          ),
          const SizedBox(height: 22),
          SectionHeading(
            title: strings.text('your_plan'),
            trailing: Chip(
              label: Text('${_completionPct()}% ready'),
              backgroundColor: AppColors.paleTeal,
            ),
          ),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(
              value: _completionPct() / 100,
              minHeight: 7,
              backgroundColor: AppColors.line,
              color: AppColors.teal,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            strings.text('plan_subtitle'),
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          const SizedBox(height: 12),
          SurfaceCard(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            child: Column(
              children: [
                _PlanStep(
                  number: '01',
                  title: strings.text('plan_step_1'),
                  complete:
                      widget.destination != null ||
                      widget.completedChecklistIds.contains('step_1'),
                  onTap: () => widget.onToggleChecklist('step_1'),
                ),
                const Divider(height: 1),
                _PlanStep(
                  number: '02',
                  title: strings.text('plan_step_2'),
                  complete: widget.completedChecklistIds.contains('step_2'),
                  onTap: () => widget.onNavigate(1),
                ),
                const Divider(height: 1),
                _PlanStep(
                  number: '03',
                  title: strings.text('plan_step_3'),
                  complete: widget.completedChecklistIds.contains('step_3'),
                  onTap: () => widget.onNavigate(2),
                ),
                const Divider(height: 1),
                _PlanStep(
                  number: '04',
                  title: strings.text('plan_step_4'),
                  complete: widget.completedChecklistIds.contains('step_4'),
                  onTap: () => widget.onNavigate(3),
                ),
              ],
            ),
          ),
          const SizedBox(height: 22),
          _FeatureCard(
            icon: Icons.flight_takeoff_rounded,
            title: strings.text('explore_flights'),
            subtitle: strings.text('explore_flights_subtitle'),
            accent: AppColors.paleTeal,
            onTap: () => widget.onNavigate(1),
          ),
          const SizedBox(height: 10),
          _FeatureCard(
            icon: Icons.bed_rounded,
            title: strings.text('find_housing'),
            subtitle: strings.text('find_housing_subtitle'),
            accent: AppColors.paleAmber,
            onTap: () => widget.onNavigate(2),
          ),
          const SizedBox(height: 10),
          _FeatureCard(
            icon: Icons.local_taxi_outlined,
            title: strings.text('local_services'),
            subtitle: strings.text('local_services_detail'),
            accent: AppColors.paleCoral,
            onTap: () => widget.onNavigate(3),
          ),
          const SizedBox(height: 20),
          _RelocationBudgetCard(
            marketCode: widget.marketCode,
            citySlug: widget.destinationKey,
            fxGbpPerEur: (fxGbp is num) ? fxGbp.toDouble() : null,
            onSearchStays: () => widget.onNavigate(2),
          ),
        ],
      ),
    );
  }

  int _completionPct() {
    var done = 0;
    if (widget.destination != null ||
        widget.completedChecklistIds.contains('step_1')) {
      done++;
    }
    if (widget.completedChecklistIds.contains('step_2')) done++;
    if (widget.completedChecklistIds.contains('step_3')) done++;
    if (widget.completedChecklistIds.contains('step_4')) done++;
    return (done * 25);
  }
}

class _RelocationBudgetCard extends StatefulWidget {
  const _RelocationBudgetCard({
    required this.marketCode,
    required this.citySlug,
    required this.fxGbpPerEur,
    required this.onSearchStays,
  });

  final String marketCode;
  final String? citySlug;
  final double? fxGbpPerEur;
  final VoidCallback onSearchStays;

  @override
  State<_RelocationBudgetCard> createState() => _RelocationBudgetCardState();
}

class _RelocationBudgetCardState extends State<_RelocationBudgetCard> {
  int _months = 6;
  bool _includeArrivalPack = true;

  @override
  Widget build(BuildContext context) {
    final baseMinEur = widget.marketCode == 'FR'
        ? 540
        : (widget.marketCode == 'GB' ? 890 : 520);
    final baseMaxEur = widget.marketCode == 'FR'
        ? 1120
        : (widget.marketCode == 'GB' ? 1580 : 1020);
    final fx = (widget.marketCode == 'GB' && widget.fxGbpPerEur != null)
        ? widget.fxGbpPerEur!
        : 1.0;
    final symbol = widget.marketCode == 'GB' && widget.fxGbpPerEur != null
        ? 'GBP'
        : 'EUR';
    final avgMonthly = (((baseMinEur + baseMaxEur) / 2) * fx).round();
    final depositEst = (avgMonthly * 1.2).round();
    final arrivalEst = _includeArrivalPack ? (95 * fx).round() : 0;
    final moveInEst = avgMonthly + depositEst + arrivalEst;
    final semesterEst = (avgMonthly * _months) + depositEst + arrivalEst;

    return SurfaceCard(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.calculate_outlined, color: AppColors.teal),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Move-in & semester budget planner',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              Text(
                '$symbol $moveInEst upfront',
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  color: AppColors.teal,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            'Stay duration: $_months months · Estimated rent $symbol $avgMonthly/mo · Total period: $symbol $semesterEst',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          Slider(
            value: _months.toDouble(),
            min: 1,
            max: 12,
            divisions: 11,
            label: '$_months mo',
            onChanged: (v) => setState(() => _months = v.round()),
          ),
          Wrap(
            spacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              FilterChip(
                label: const Text('Include eSIM + Airport Transfer'),
                selected: _includeArrivalPack,
                onSelected: (v) => setState(() => _includeArrivalPack = v),
              ),
              TextButton.icon(
                onPressed: widget.onSearchStays,
                icon: const Icon(Icons.search_rounded, size: 16),
                label: Text('Browse ${widget.citySlug ?? widget.marketCode} stays'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _PlanStep extends StatelessWidget {
  const _PlanStep({
    required this.number,
    required this.title,
    this.complete = false,
    this.onTap,
  });

  final String number;
  final String title;
  final bool complete;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 13),
      child: Row(
        children: [
          Container(
            height: 32,
            width: 32,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: complete ? AppColors.paleTeal : AppColors.canvas,
              borderRadius: BorderRadius.circular(11),
            ),
            child: complete
                ? const Icon(Icons.check_rounded, size: 18, color: AppColors.teal)
                : Text(
                    number,
                    style: const TextStyle(
                      color: AppColors.mutedInk,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Text(title, style: Theme.of(context).textTheme.titleMedium),
          ),
          const Icon(Icons.chevron_right_rounded, color: AppColors.mutedInk),
        ],
      ),
    ),
  );
}

class _FeatureCard extends StatelessWidget {
  const _FeatureCard({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.accent,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final Color accent;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => SurfaceCard(
    onTap: onTap,
    padding: const EdgeInsets.all(16),
    child: Row(
      children: [
        IconTile(icon: icon, background: accent, foreground: AppColors.ink),
        const SizedBox(width: 14),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 3),
              Text(subtitle, style: Theme.of(context).textTheme.bodyMedium),
            ],
          ),
        ),
        const Icon(Icons.arrow_forward_rounded, color: AppColors.teal),
      ],
    ),
  );
}
