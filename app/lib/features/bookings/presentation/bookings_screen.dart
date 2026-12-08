import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/network/backend_api_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/product_widgets.dart';

class BookingsScreen extends StatefulWidget {
  const BookingsScreen({
    required this.api,
    required this.marketCode,
    required this.destinationKey,
    required this.onNavigate,
    super.key,
  });

  final BackendApiClient api;
  final String marketCode;
  final String? destinationKey;
  final ValueChanged<int> onNavigate;

  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen> {
  int _subTab = 0; // 0: bookings, 1: inquiries, 2: arrival services
  List<Map<String, dynamic>> _bookings = const [];
  List<Map<String, dynamic>> _inquiries = const [];
  List<Map<String, dynamic>> _services = const [];
  List<Map<String, dynamic>> _serviceOrders = const [];
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    unawaited(_refresh());
  }

  @override
  void didUpdateWidget(covariant BookingsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.marketCode != widget.marketCode) {
      unawaited(_refresh());
    }
  }

  Future<void> _refresh() async {
    setState(() => _loading = true);
    final srvRes = await widget.api.listServices(market: widget.marketCode);
    var bookings = _bookings;
    var inquiries = _inquiries;
    var orders = _serviceOrders;

    if (widget.api.authToken != null) {
      final results = await Future.wait([
        widget.api.listBookings(),
        widget.api.listInquiries(),
        widget.api.listServiceOrders(),
      ]);
      bookings = _listOfMaps(results[0].body['bookings']);
      inquiries = _listOfMaps(results[1].body['inquiries']);
      orders = _listOfMaps(results[2].body['orders']);
    }

    if (!mounted) return;
    setState(() {
      _loading = false;
      _services = _listOfMaps(srvRes.body['services']);
      _bookings = bookings;
      _inquiries = inquiries;
      _serviceOrders = orders;
    });
  }

  Future<void> _orderService(Map<String, dynamic> service) async {
    if (widget.api.authToken == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Sign in from Account tab to request arrival services.'),
        ),
      );
      return;
    }
    final res = await widget.api.createServiceOrder({
      'serviceCode': '${service['code']}',
      'market': widget.marketCode,
      'city': widget.destinationKey ??
          (widget.marketCode == 'FR'
              ? 'paris'
              : widget.marketCode == 'GB'
              ? 'london'
              : 'rome'),
      'scheduledDate': '2027-09-01',
    });
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.isSuccess
              ? 'Service order created: ${res.body['order']?['bookingReference']}'
              : (res.message ?? 'Could not order service.'),
        ),
      ),
    );
    await _refresh();
  }

  List<Map<String, dynamic>> _listOfMaps(Object? raw) => raw is List
      ? raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
      : const [];

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    return ScreenPadding(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: ScreenHeading(title: strings.text('bookings_title'))),
              IconButton(
                onPressed: _loading ? null : _refresh,
                icon: const Icon(Icons.refresh_rounded),
              ),
            ],
          ),
          const SizedBox(height: 14),
          SegmentedButton<int>(
            segments: [
              ButtonSegment(value: 0, label: Text(strings.text('bookings_subtab'))),
              ButtonSegment(value: 1, label: Text(strings.text('inquiries_title'))),
              ButtonSegment(value: 2, label: Text(strings.text('services_title'))),
            ],
            selected: {_subTab},
            onSelectionChanged: (v) => setState(() => _subTab = v.first),
            showSelectedIcon: false,
          ),
          const SizedBox(height: 16),
          if (_subTab == 0) ...[
            if (_bookings.isEmpty)
              SurfaceCard(
                padding: const EdgeInsets.fromLTRB(22, 26, 22, 22),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const IconTile(
                      icon: Icons.luggage_rounded,
                      background: AppColors.paleTeal,
                      size: 56,
                    ),
                    const SizedBox(height: 16),
                    Text(
                      strings.text('bookings_empty'),
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                    const SizedBox(height: 6),
                    Text(
                      strings.text('bookings_empty_detail'),
                      style: Theme.of(context).textTheme.bodyMedium,
                    ),
                    const SizedBox(height: 18),
                    PrimaryActionButton(
                      label: strings.text('plan_a_trip'),
                      icon: Icons.arrow_forward_rounded,
                      onPressed: () => widget.onNavigate(1),
                    ),
                  ],
                ),
              )
            else
              ..._bookings.map(
                (b) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: SurfaceCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Text(
                              '${b['publicReference']}',
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                            const Spacer(),
                            Chip(label: Text('${b['bookingStatus']}')),
                          ],
                        ),
                        Text('Supplier: ${b['supplier']} · Ticket: ${b['ticketStatus']}'),
                        Text('Total: ${b['currency']} ${(int.tryParse('${b['totalMinor']}') ?? 0) / 100}'),
                      ],
                    ),
                  ),
                ),
              ),
          ] else if (_subTab == 1) ...[
            if (_inquiries.isEmpty)
              const NoticeCard(
                title: 'No housing inquiries yet',
                message: 'Tap any student residence or apartment and submit an inquiry.',
              )
            else
              ..._inquiries.map(
                (inq) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: SurfaceCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${inq['propertyName']}',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                            ),
                            Chip(label: Text('${inq['status']}')),
                          ],
                        ),
                        Text('${inq['city']} · ${inq['checkIn']} → ${inq['checkOut']}'),
                      ],
                    ),
                  ),
                ),
              ),
          ] else ...[
            if (_serviceOrders.isNotEmpty) ...[
              SectionHeading(title: 'Your active orders'),
              const SizedBox(height: 8),
              ..._serviceOrders.map(
                (o) => Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: SurfaceCard(
                    child: Row(
                      children: [
                        Expanded(
                          child: Text('${o['serviceCode']} · ${o['bookingReference']}'),
                        ),
                        Chip(label: Text('${o['status']}')),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 14),
            ],
            if (_services.isEmpty)
              const NoticeCard(
                title: 'Arrival services catalog',
                message: 'Connect to the Casova backend to load market services.',
              )
            else
              ..._services.map(
                (srv) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: SurfaceCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${srv['titleEn'] ?? srv['code']}',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                            ),
                            Text(
                              '${srv['currency']} ${((srv['feeMinor'] as num?) ?? 0) / 100}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                color: AppColors.teal,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text('${srv['description'] ?? ''}'),
                        const SizedBox(height: 10),
                        Align(
                          alignment: Alignment.centerRight,
                          child: FilledButton.tonal(
                            onPressed: () => _orderService(srv),
                            child: const Text('Request service'),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
          ],
        ],
      ),
    );
  }
}
