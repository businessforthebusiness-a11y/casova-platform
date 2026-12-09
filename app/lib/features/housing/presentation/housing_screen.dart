import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/network/backend_api_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/motion_widgets.dart';
import '../../../core/widgets/offer_results_panel.dart';
import '../../../core/widgets/product_widgets.dart';

enum _HousingType { short, student, long }

class HousingScreen extends StatefulWidget {
  const HousingScreen({
    required this.destination,
    required this.destinationKey,
    required this.marketCode,
    required this.currencyCode,
    required this.api,
    required this.onChooseDestination,
    this.universityLat,
    this.universityLon,
    super.key,
  });

  final String? destination;
  final String? destinationKey;
  final String marketCode;
  final String currencyCode;
  final TravelSearchApi api;
  final VoidCallback onChooseDestination;
  final double? universityLat;
  final double? universityLon;

  @override
  State<HousingScreen> createState() => _HousingScreenState();
}

class _HousingScreenState extends State<HousingScreen> {
  bool _roommateMode = false;
  late _HousingType _type;
  late DateTime _checkIn;
  late DateTime _checkOut;
  bool _showFilters = false;
  bool _billsIncludedOnly = false;
  bool _cancellableOnly = false;
  int? _maxBudgetMajor;
  bool _isSearching = false;
  ApiResponse? _searchResponse;
  List<Map<String, dynamic>> _roommates = const [];

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _checkIn = now.add(const Duration(days: 7));
    _checkOut = now.add(const Duration(days: 14));
    _type = widget.marketCode == 'FR'
        ? _HousingType.student
        : _HousingType.short;
  }

  @override
  void didUpdateWidget(covariant HousingScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.marketCode != widget.marketCode ||
        oldWidget.destinationKey != widget.destinationKey) {
      _searchResponse = null;
      if (oldWidget.marketCode != widget.marketCode) {
        _type = widget.marketCode == 'FR'
            ? _HousingType.student
            : _HousingType.short;
      }
      if (_roommateMode) unawaited(_loadRoommates());
    }
  }

  String _titleFor(AppStrings strings, _HousingType type) => switch (type) {
    _HousingType.short => strings.text('short_stay'),
    _HousingType.student => strings.text('student_housing'),
    _HousingType.long => strings.text('long_term'),
  };

  String _subtitleFor(AppStrings strings, _HousingType type) => switch (type) {
    _HousingType.short => strings.text('short_stay_detail'),
    _HousingType.student => strings.text('student_housing_detail'),
    _HousingType.long => strings.text('long_term_detail'),
  };

  IconData _iconFor(_HousingType type) => switch (type) {
    _HousingType.short => Icons.hotel_rounded,
    _HousingType.student => Icons.school_rounded,
    _HousingType.long => Icons.house_rounded,
  };

  String _stayTypeCode(_HousingType type) => switch (type) {
    _HousingType.short => 'SHORT_STAY',
    _HousingType.student => 'STUDENT_HOUSING',
    _HousingType.long => 'LONG_TERM',
  };

  String _dateForApi(DateTime date) =>
      '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';

  Future<void> _pickDate({required bool isCheckOut}) async {
    final now = DateTime.now();
    final minimum = isCheckOut ? _checkIn.add(const Duration(days: 1)) : now;
    final current = isCheckOut ? _checkOut : _checkIn;
    final initial = current.isBefore(minimum) ? minimum : current;
    final date = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: minimum,
      lastDate: DateTime(now.year + 2),
      helpText: AppStrings.of(context).text('choose_date'),
    );
    if (date == null) return;
    setState(() {
      if (isCheckOut) {
        _checkOut = date;
      } else {
        _checkIn = date;
        if (!_checkOut.isAfter(date)) {
          _checkOut = date.add(const Duration(days: 7));
        }
      }
      _searchResponse = null;
    });
  }

  Future<void> _search(AppStrings strings) async {
    final city = (widget.destinationKey?.trim().isNotEmpty ?? false)
        ? widget.destinationKey!.trim()
        : 'cairo';
    setState(() {
      _isSearching = true;
      _searchResponse = null;
    });
    final response = await widget.api.searchHousing({
      'market': widget.marketCode,
      'city': city,
      'stayType': _stayTypeCode(_type),
      'checkIn': _dateForApi(_checkIn),
      'checkOut': _dateForApi(_checkOut),
      'guests': 1,
      'currency': widget.currencyCode,
      if (_maxBudgetMajor != null) 'maxBudgetMinor': _maxBudgetMajor! * 100,
      if (_billsIncludedOnly) 'billsIncludedOnly': true,
      if (_cancellableOnly) 'cancellableOnly': true,
      if (widget.universityLat != null) 'universityLat': widget.universityLat,
      if (widget.universityLon != null) 'universityLon': widget.universityLon,
    });
    if (!mounted) return;
    setState(() {
      _isSearching = false;
      _searchResponse = response;
    });
  }

  Future<void> _loadRoommates() async {
    final api = widget.api;
    if (api is! BackendApiClient) return;
    setState(() => _isSearching = true);
    final res = await api.searchRoommates(
      market: widget.marketCode,
      city: widget.destinationKey,
    );
    if (!mounted) return;
    setState(() {
      _isSearching = false;
      _roommates = (res.body['profiles'] as List?)
              ?.whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList() ??
          const [];
    });
  }

  Future<void> _openRoommateProfileForm() async {
    final api = widget.api;
    if (api is! BackendApiClient || api.authToken == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Sign in from Account tab to publish a roommate card.'),
        ),
      );
      return;
    }
    final aliasCtrl = TextEditingController();
    final budgetCtrl = TextEditingController(text: '650');
    final bioCtrl = TextEditingController();
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Your roommate compatibility card'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: aliasCtrl,
              decoration: const InputDecoration(labelText: 'First name / alias'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: budgetCtrl,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(
                labelText: 'Monthly budget (${widget.currencyCode})',
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: bioCtrl,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Study & lifestyle notes (no private phone)',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Publish'),
          ),
        ],
      ),
    );
    if (saved != true || !mounted) return;
    final budget = (int.tryParse(budgetCtrl.text.trim()) ?? 650) * 100;
    await api.upsertRoommateProfile({
      'displayAlias': aliasCtrl.text.trim().isEmpty
          ? 'Student'
          : aliasCtrl.text.trim(),
      'market': widget.marketCode,
      'city': widget.destinationKey ?? 'paris',
      'monthlyBudgetMinor': budget,
      'currency': widget.currencyCode,
      'moveInMonth': '2027-09',
      'quietHours': 'BALANCED',
      'cleanlinessLevel': 4,
      'smokingAllowed': false,
      'petsAllowed': false,
      'bio': bioCtrl.text.trim(),
    });
    await _loadRoommates();
  }

  Future<void> _sendRoommateIntro(String receiverProfileId, String alias) async {
    final api = widget.api;
    if (api is! BackendApiClient || api.authToken == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Sign in from Account tab to send a roommate intro.'),
        ),
      );
      return;
    }
    final msgCtrl = TextEditingController(
      text: 'Hi $alias, moving to ${widget.destinationKey ?? widget.marketCode} soon — would you like to connect about shared housing?',
    );
    final send = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Introduce yourself to $alias'),
        content: TextField(
          controller: msgCtrl,
          maxLines: 3,
          decoration: const InputDecoration(
            labelText: 'Private intro message',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Send intro'),
          ),
        ],
      ),
    );
    if (send != true || !mounted) return;
    final res = await api.sendRoommateIntro({
      'receiverProfileId': receiverProfileId,
      'message': msgCtrl.text.trim(),
    });
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.isSuccess
              ? 'Intro sent privately to $alias!'
              : (res.message ?? 'Could not send intro.'),
        ),
      ),
    );
  }

  Future<void> _openPartnerListingForm() async {
    final api = widget.api;
    if (api is! BackendApiClient || api.authToken == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Sign in from Account tab to publish a room listing.'),
        ),
      );
      return;
    }
    final titleCtrl = TextEditingController();
    final areaCtrl = TextEditingController();
    final priceCtrl = TextEditingController(text: '680');
    var instantBook = true;
    var billsIncluded = true;

    final submit = await showDialog<bool>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDlg) => AlertDialog(
          title: const Text('Publish Verified Room / Stay'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Property / Room title',
                    hintText: 'Bright private studio near university',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: areaCtrl,
                  decoration: const InputDecoration(labelText: 'District / Area'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: priceCtrl,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(
                    labelText: _type == _HousingType.short
                        ? 'Nightly rate (${widget.currencyCode})'
                        : 'Monthly rent (${widget.currencyCode})',
                  ),
                ),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: billsIncluded,
                  onChanged: (v) => setDlg(() => billsIncluded = v ?? false),
                  title: const Text('Bills & Wi-Fi included'),
                ),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: instantBook,
                  onChanged: (v) => setDlg(() => instantBook = v ?? false),
                  title: const Text('Enable instant Visa checkout'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text('Publish live'),
            ),
          ],
        ),
      ),
    );

    if (submit != true || !mounted) return;
    final major = int.tryParse(priceCtrl.text.trim()) ?? 680;
    final minor = (major > 0 ? major : 680) * 100;
    final isShort = _type == _HousingType.short;
    final res = await api.createPartnerListing({
      'market': widget.marketCode,
      'city': widget.destinationKey ??
          (widget.marketCode == 'FR'
              ? 'paris'
              : widget.marketCode == 'GB'
                  ? 'london'
                  : 'rome'),
      'stayType': _stayTypeCode(_type),
      'title': titleCtrl.text.trim().isEmpty
          ? 'Verified Student Studio'
          : titleCtrl.text.trim(),
      'propertyType': isShort ? 'HOTEL_ROOM' : 'STUDIO',
      if (areaCtrl.text.trim().isNotEmpty) 'area': areaCtrl.text.trim(),
      'currency': widget.currencyCode,
      if (isShort) 'nightlyRateMinor': minor else 'monthlyRentMinor': minor,
      'depositMinor': isShort ? 0 : minor,
      'billsIncluded': billsIncluded,
      'instantBook': instantBook,
    });
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.isSuccess
              ? 'Published! Your listing is now live in Casova search.'
              : (res.message ?? 'Could not publish listing.'),
        ),
      ),
    );
  }

  String _responseMessage(AppStrings strings, ApiResponse response) =>
      switch (response.code) {
        'BACKEND_UNREACHABLE' => strings.text('backend_unreachable'),
        'LODGING_SUPPLIERS_NOT_CONFIGURED' ||
        'LODGING_SUPPLIERS_UNAVAILABLE' => strings.text('supplier_unavailable'),
        _ => response.message ?? strings.text('search_failed'),
      };

  bool _hasProviderStatuses(ApiResponse response) =>
      response.body['providers'] is List &&
      (response.body['providers'] as List).isNotEmpty;

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final apiClient =
        widget.api is BackendApiClient ? widget.api as BackendApiClient : null;

    return ScreenPadding(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AnimatedFadeSlide(
            child: HeroHeaderBanner(
              badge: '🏨 WORLDWIDE HOTELS, HOSTELS & STAYS',
              title: strings.text('housing_title'),
              subtitle:
                  'Compare budget hostels, student dorms, apartments, and 5-star luxury resorts in any city worldwide.',
            ),
          ),
          const SizedBox(height: 14),
          SegmentedButton<bool>(
            segments: [
              ButtonSegment(
                value: false,
                label: Text(strings.text('stays_tab')),
                icon: const Icon(Icons.apartment_rounded),
              ),
              ButtonSegment(
                value: true,
                label: Text(strings.text('roommates_tab')),
                icon: const Icon(Icons.groups_2_outlined),
              ),
            ],
            selected: {_roommateMode},
            onSelectionChanged: (val) {
              setState(() => _roommateMode = val.first);
              if (val.first) unawaited(_loadRoommates());
            },
            showSelectedIcon: false,
          ),
          const SizedBox(height: 16),
          if (_roommateMode) ...[
            PrimaryActionButton(
              label: 'Create / Edit My Roommate Card',
              icon: Icons.person_add_alt_rounded,
              onPressed: _openRoommateProfileForm,
            ),
            const SizedBox(height: 14),
            if (_roommates.isEmpty)
              NoticeCard(
                title: 'No roommate cards in this city yet',
                message:
                    'Profiles only expose study/budget/lifestyle compatibility — never personal phone numbers before mutual approval.',
                icon: Icons.privacy_tip_outlined,
                color: AppColors.paleTeal,
              )
            else
              ..._roommates.map(
                (p) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: SurfaceCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${p['displayAlias']} · ${p['city']}',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                            ),
                            Text(
                              '${p['currency']} ${(int.tryParse('${p['monthlyBudgetMinor']}') ?? 0) ~/ 100}/mo',
                              style: const TextStyle(
                                color: AppColors.teal,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Quiet: ${p['quietHours']} · Cleanliness: ${p['cleanlinessLevel']}/5 · Move-in: ${p['moveInMonth']}',
                          style: Theme.of(context).textTheme.bodyMedium,
                        ),
                        if (p['bio'] != null && '${p['bio']}'.isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Text('${p['bio']}'),
                        ],
                        const SizedBox(height: 8),
                        Align(
                          alignment: Alignment.centerRight,
                          child: FilledButton.tonalIcon(
                            onPressed: () => _sendRoommateIntro(
                              '${p['id']}',
                              '${p['displayAlias']}',
                            ),
                            icon: const Icon(Icons.waving_hand_outlined, size: 16),
                            label: const Text('Send private intro'),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
          ] else ...[
            SectionHeading(title: strings.text('select_city')),
            const SizedBox(height: 8),
            SurfaceCard(
              onTap: widget.onChooseDestination,
              padding: const EdgeInsets.all(15),
              child: Row(
                children: [
                  const IconTile(
                    icon: Icons.public_rounded,
                    background: AppColors.paleTeal,
                    foreground: AppColors.teal,
                    size: 42,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          widget.destination ?? 'Cairo',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        Text(
                          'Tap to search any city or country worldwide',
                          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: AppColors.teal,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const Icon(
                    Icons.expand_more_rounded,
                    color: AppColors.mutedInk,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            SectionHeading(title: strings.text('stay_dates')),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: DestinationField(
                    label: strings.text('check_in'),
                    value: MaterialLocalizations.of(context)
                        .formatMediumDate(_checkIn),
                    hint: strings.text('choose_date'),
                    icon: Icons.calendar_month_rounded,
                    onTap: () => _pickDate(isCheckOut: false),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: DestinationField(
                    label: strings.text('check_out'),
                    value: MaterialLocalizations.of(context)
                        .formatMediumDate(_checkOut),
                    hint: strings.text('choose_date'),
                    icon: Icons.event_available_rounded,
                    onTap: () => _pickDate(isCheckOut: true),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            ChoiceChipCard(
              icon: _iconFor(_HousingType.short),
              title: _titleFor(strings, _HousingType.short),
              subtitle: _subtitleFor(strings, _HousingType.short),
              selected: _type == _HousingType.short,
              onTap: () => setState(() {
                _type = _HousingType.short;
                _searchResponse = null;
              }),
            ),
            const SizedBox(height: 8),
            ChoiceChipCard(
              icon: _iconFor(_HousingType.student),
              title: _titleFor(strings, _HousingType.student),
              subtitle: _subtitleFor(strings, _HousingType.student),
              selected: _type == _HousingType.student,
              onTap: () => setState(() {
                _type = _HousingType.student;
                _searchResponse = null;
              }),
            ),
            const SizedBox(height: 8),
            ChoiceChipCard(
              icon: _iconFor(_HousingType.long),
              title: _titleFor(strings, _HousingType.long),
              subtitle: _subtitleFor(strings, _HousingType.long),
              selected: _type == _HousingType.long,
              onTap: () => setState(() {
                _type = _HousingType.long;
                _searchResponse = null;
              }),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                ActionChip(
                  avatar: Icon(
                    _showFilters ? Icons.expand_less_rounded : Icons.tune_rounded,
                    size: 16,
                  ),
                  label: Text(_showFilters ? 'Hide filters' : 'Filters (optional)'),
                  onPressed: () => setState(() => _showFilters = !_showFilters),
                ),
              ],
            ),
            AnimatedCrossFade(
              firstChild: const SizedBox.shrink(),
              secondChild: Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    FilterChip(
                      label: Text(strings.text('bills_included')),
                      selected: _billsIncludedOnly,
                      onSelected: (v) => setState(() => _billsIncludedOnly = v),
                    ),
                    FilterChip(
                      label: Text(strings.text('cancellable')),
                      selected: _cancellableOnly,
                      onSelected: (v) => setState(() => _cancellableOnly = v),
                    ),
                    for (final cap in const [null, 500, 900, 1500])
                      ChoiceChip(
                        label: Text(
                          cap == null
                              ? 'Any budget'
                              : '≤ ${widget.currencyCode} $cap',
                        ),
                        selected: _maxBudgetMajor == cap,
                        onSelected: (_) => setState(() => _maxBudgetMajor = cap),
                      ),
                  ],
                ),
              ),
              crossFadeState: _showFilters
                  ? CrossFadeState.showSecond
                  : CrossFadeState.showFirst,
              duration: const Duration(milliseconds: 220),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: PrimaryActionButton(
                    label: _isSearching
                        ? strings.text('searching')
                        : strings.text('search_stays'),
                    icon: Icons.search_rounded,
                    onPressed: _isSearching ? null : () => _search(strings),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton.filledTonal(
                  tooltip: 'Publish verified room / landlord',
                  onPressed: _openPartnerListingForm,
                  icon: const Icon(Icons.add_home_work_outlined),
                ),
              ],
            ),
            const SizedBox(height: 16),
            AnimatedSwitcher(
              duration: const Duration(milliseconds: 300),
              child: _isSearching
                  ? const SearchResultsSkeleton(key: ValueKey('stay_loading'), itemCount: 3)
                  : _buildStayResults(strings, apiClient),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildStayResults(AppStrings strings, BackendApiClient? apiClient) {
    final response = _searchResponse;
    if (response == null) return const SizedBox.shrink();
    if (response.isSuccess) {
      return OfferResultsPanel(
        key: const ValueKey('stay_ok'),
        response: response,
        kind: OfferSearchKind.stay,
        api: apiClient,
        citySlug: widget.destinationKey ?? 'cairo',
        checkIn: _dateForApi(_checkIn),
        checkOut: _dateForApi(_checkOut),
      );
    }
    return Column(
      key: const ValueKey('stay_err'),
      children: [
        NoticeCard(
          title: strings.text('search_failed'),
          message: _responseMessage(strings, response),
          icon: Icons.wifi_tethering_error_rounded,
          color: AppColors.paleAmber,
        ),
        if (_hasProviderStatuses(response)) ...[
          const SizedBox(height: 12),
          OfferResultsPanel(
            response: response,
            kind: OfferSearchKind.stay,
            api: apiClient,
            citySlug: widget.destinationKey ?? 'cairo',
          ),
        ],
      ],
    );
  }
}
