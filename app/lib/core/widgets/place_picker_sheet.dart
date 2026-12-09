import 'dart:async';

import 'package:flutter/material.dart';

import '../localization/app_strings.dart';
import '../location/device_location_service.dart';
import '../network/backend_api_client.dart';
import '../settings/global_places.dart';
import '../theme/app_theme.dart';
import 'motion_widgets.dart';

class PickedPlace {
  const PickedPlace({
    required this.displayLabel,
    required this.iataCode,
    required this.cityName,
    required this.citySlug,
    required this.countryCode,
    required this.flag,
  });

  final String displayLabel;
  final String iataCode;
  final String cityName;
  final String citySlug;
  final String countryCode;
  final String flag;
}

enum PlacePickerMode { airport, city }

class PlacePickerSheet extends StatefulWidget {
  const PlacePickerSheet({
    required this.title,
    required this.mode,
    this.api,
    super.key,
  });

  final String title;
  final PlacePickerMode mode;
  final BackendApiClient? api;

  static Future<PickedPlace?> show(
    BuildContext context, {
    required String title,
    required PlacePickerMode mode,
    BackendApiClient? api,
  }) => showModalBottomSheet<PickedPlace>(
    context: context,
    backgroundColor: Colors.transparent,
    isScrollControlled: true,
    builder: (context) => PlacePickerSheet(title: title, mode: mode, api: api),
  );

  @override
  State<PlacePickerSheet> createState() => _PlacePickerSheetState();
}

class _PlacePickerSheetState extends State<PlacePickerSheet> {
  final _controller = TextEditingController();
  String _selectedCountry = 'ALL';
  Timer? _debounce;
  bool _searchingRemote = false;
  bool _detectingGps = false;
  List<PickedPlace> _remoteResults = const [];

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    super.dispose();
  }

  Future<void> _detectGpsLocation() async {
    if (_detectingGps) return;
    setState(() => _detectingGps = true);
    final locService = DeviceLocationService();
    try {
      final detected = await locService.detectLocation(useGps: true);
      if (!mounted) return;
      final strings = AppStrings.of(context);
      final isAr = strings.locale.languageCode == 'ar';
      if (detected == null) {
        setState(() => _detectingGps = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(strings.text('location_unavailable'))),
        );
        return;
      }
      final cityTitle = isAr && detected.cityNameAr.isNotEmpty
          ? detected.cityNameAr
          : detected.cityName;
      final picked = PickedPlace(
        displayLabel: widget.mode == PlacePickerMode.airport
            ? '$cityTitle (${detected.primaryAirport})'
            : cityTitle,
        iataCode: detected.primaryAirport,
        cityName: cityTitle,
        citySlug: detected.citySlug,
        countryCode: detected.countryCode,
        flag: _flagForCountry(detected.countryCode),
      );
      Navigator.of(context).pop(picked);
    } finally {
      locService.close();
      if (mounted) setState(() => _detectingGps = false);
    }
  }

  void _onSearchChanged(String raw) {
    setState(() {});
    _debounce?.cancel();
    final q = raw.trim();
    if (q.length < 2 || widget.api == null) {
      setState(() {
        _remoteResults = const [];
        _searchingRemote = false;
      });
      return;
    }

    _debounce = Timer(const Duration(milliseconds: 220), () async {
      if (!mounted) return;
      setState(() => _searchingRemote = true);
      final res = await widget.api!.searchPlaces(q);
      if (!mounted) return;
      final list = <PickedPlace>[];
      if (res.isSuccess && res.body['places'] is List) {
        for (final item in (res.body['places'] as List).whereType<Map>()) {
          final name = item['name']?.toString() ?? '';
          final cc = item['countryCode']?.toString() ?? 'WW';
          final slug = item['slug']?.toString() ?? name.toLowerCase();
          final airport = item['primaryAirport']?.toString() ?? '';
          if (name.isEmpty) continue;
          if (widget.mode == PlacePickerMode.airport && airport.isEmpty) continue;
          list.add(
            PickedPlace(
              displayLabel: widget.mode == PlacePickerMode.airport
                  ? '$name ($airport)'
                  : name,
              iataCode: airport,
              cityName: name,
              citySlug: slug,
              countryCode: cc,
              flag: _flagForCountry(cc),
            ),
          );
        }
      }
      setState(() {
        _remoteResults = list;
        _searchingRemote = false;
      });
    });
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final isAr = strings.locale.languageCode == 'ar';
    final query = _controller.text.trim();
    final localMatches = searchGlobalPlaces(
      query,
      countryFilter: _selectedCountry,
    );
    final upperQuery = query.toUpperCase();
    final isRawIata = RegExp(r'^[A-Z]{3}$').hasMatch(upperQuery);

    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(context).viewInsets.bottom,
        ),
        child: Material(
          color: AppColors.surface,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
          clipBehavior: Clip.antiAlias,
          child: Container(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.sizeOf(context).height * 0.85,
            ),
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 44,
                  height: 4,
                  decoration: BoxDecoration(
                    color: AppColors.line,
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      widget.title,
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _controller,
                autofocus: true,
                onChanged: _onSearchChanged,
                decoration: InputDecoration(
                  hintText: strings.text('pick_city_hint'),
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
                              onPressed: () {
                                _controller.clear();
                                _onSearchChanged('');
                              },
                              icon: const Icon(Icons.clear_rounded),
                            )
                          : null),
                ),
              ),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: FilledButton.tonalIcon(
                  onPressed: _detectingGps ? null : _detectGpsLocation,
                  icon: _detectingGps
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.my_location_rounded, size: 18),
                  label: Text(
                    _detectingGps
                        ? strings.text('detecting_location')
                        : strings.text('detect_location_gps'),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              SizedBox(
                height: 38,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  children: quickCountryFilters.map((c) {
                    final selected = _selectedCountry == c.code;
                    return Padding(
                      padding: const EdgeInsetsDirectional.only(end: 8),
                      child: ChoiceChip(
                        label: Text('${c.flag} ${c.label}'),
                        selected: selected,
                        onSelected: (_) =>
                            setState(() => _selectedCountry = c.code),
                      ),
                    );
                  }).toList(growable: false),
                ),
              ),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: FilledButton.tonalIcon(
                  onPressed: _detectingGps ? null : _detectGpsLocation,
                  icon: _detectingGps
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.my_location_rounded, size: 18),
                  label: Text(
                    _detectingGps
                        ? strings.text('detecting_location')
                        : strings.text('detect_location_gps'),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              if (widget.mode == PlacePickerMode.city && query.length >= 2) ...[
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: () => Navigator.of(context).pop(
                      PickedPlace(
                        displayLabel: query,
                        iataCode: '',
                        cityName: query,
                        citySlug: query.toLowerCase().replaceAll(' ', '-'),
                        countryCode: _selectedCountry == 'ALL'
                            ? 'WW'
                            : _selectedCountry,
                        flag: '🌍',
                      ),
                    ),
                    icon: const Icon(Icons.public_rounded),
                    label: Text('Search hotels & stays in "$query"'),
                  ),
                ),
                const SizedBox(height: 6),
              ] else if (widget.mode == PlacePickerMode.airport && isRawIata) ...[
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: () => Navigator.of(context).pop(
                      PickedPlace(
                        displayLabel: '$upperQuery Airport ($upperQuery)',
                        iataCode: upperQuery,
                        cityName: upperQuery,
                        citySlug: upperQuery.toLowerCase(),
                        countryCode: 'WW',
                        flag: '✈️',
                      ),
                    ),
                    icon: const Icon(Icons.flight_takeoff_rounded),
                    label: Text('Use airport code "$upperQuery" directly'),
                  ),
                ),
                const SizedBox(height: 6),
              ],
              Expanded(
                child: ListView(
                  children: [
                    ...localMatches.asMap().entries.map((entry) {
                      final p = entry.value;
                      return AnimatedFadeSlide(
                        delayMs: (entry.key * 25).clamp(0, 200),
                        offsetY: 10,
                        child: ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: Container(
                            width: 44,
                            height: 44,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: p.isBudgetHub
                                  ? AppColors.paleAmber
                                  : AppColors.paleTeal,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Text(
                              p.flag,
                              style: const TextStyle(fontSize: 20),
                            ),
                          ),
                          title: Text(
                            widget.mode == PlacePickerMode.airport
                                ? '${isAr ? p.cityAr : p.city} (${p.iata})'
                                : (isAr ? p.cityAr : p.city),
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          subtitle: Text(
                            widget.mode == PlacePickerMode.airport
                                ? '${isAr ? p.countryAr.split(' ').first : p.countryEn} · ${isAr ? p.countryEn : p.countryAr.split(' ').first}${p.isBudgetHub ? ' · Budget Hub' : ''}'
                                : '${isAr ? p.countryAr.split(' ').first : p.countryEn} · ${p.iata}',
                          ),
                          trailing: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 9,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: AppColors.canvas,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(color: AppColors.line),
                            ),
                            child: Text(
                              p.iata,
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 12,
                                color: AppColors.teal,
                              ),
                            ),
                          ),
                          onTap: () => Navigator.of(context).pop(
                            PickedPlace(
                              displayLabel: widget.mode == PlacePickerMode.airport
                                  ? '${isAr ? p.cityAr : p.city} (${p.iata})'
                                  : (isAr ? p.cityAr : p.city),
                              iataCode: p.iata,
                              cityName: p.city,
                              citySlug: p.citySlug,
                              countryCode: p.countryCode,
                              flag: p.flag,
                            ),
                          ),
                        ),
                      );
                    }),
                    if (_remoteResults.isNotEmpty) ...[
                      const Divider(),
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Text(
                          'Global Destinations',
                          style: Theme.of(context).textTheme.labelLarge,
                        ),
                      ),
                      ..._remoteResults.map(
                        (r) => ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: Container(
                            width: 44,
                            height: 44,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: AppColors.blueGray,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Text(
                              r.flag,
                              style: const TextStyle(fontSize: 20),
                            ),
                          ),
                          title: Text(r.displayLabel),
                          subtitle: Text(
                            widget.mode == PlacePickerMode.airport
                                ? 'Nearest international airport: ${r.iataCode} (${r.countryCode})'
                                : 'Country: ${r.countryCode}',
                          ),
                          onTap: () => Navigator.of(context).pop(r),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    ),
    );
  }
}

String _flagForCountry(String cc) => switch (cc.toUpperCase()) {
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
  'CH' => '🇨🇭',
  'AT' => '🇦🇹',
  'PT' => '🇵🇹',
  'US' => '🇺🇸',
  'CA' => '🇨🇦',
  'JP' => '🇯🇵',
  'TH' => '🇹🇭',
  'MY' => '🇲🇾',
  'ID' => '🇮🇩',
  'MV' => '🇲🇻',
  _ => '🌍',
};
