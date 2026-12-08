import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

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
    if (oldWidget.marketCode != widget.marketCode ||
        oldWidget.api.authToken != widget.api.authToken) {
      unawaited(_refresh());
    }
  }

  Future<void> _refresh() async {
    setState(() => _loading = true);
    final srvRes = await widget.api.listServices(market: widget.marketCode);
    var bookings = const <Map<String, dynamic>>[];
    var inquiries = const <Map<String, dynamic>>[];
    var orders = const <Map<String, dynamic>>[];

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

  Future<void> _launchCheckout(String url) async {
    final uri = Uri.tryParse(url);
    if (uri == null) return;
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  Future<void> _syncPayment(String publicReference) async {
    setState(() => _loading = true);
    final res = await widget.api.syncBookingPayment(publicReference);
    if (!mounted) return;
    setState(() => _loading = false);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.isSuccess
              ? 'Booking $publicReference: ${res.body['bookingStatus']} · Ticket: ${res.body['ticketStatus']}'
              : (res.message ?? 'Could not verify payment right now.'),
        ),
      ),
    );
    await _refresh();
  }

  Future<void> _openTicketPass(String publicReference) async {
    setState(() => _loading = true);
    final res = await widget.api.getTicket(publicReference);
    if (!mounted) return;
    setState(() => _loading = false);
    if (!res.isSuccess) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.message ?? 'Unable to load ticket.')),
      );
      return;
    }

    final ticket = res.body;
    final itinerary = ticket['itinerary'] is Map
        ? Map<String, dynamic>.from(ticket['itinerary'] as Map)
        : const <String, dynamic>{};
    final segments = _listOfMaps(itinerary['segments']);
    final travellers = _listOfMaps(ticket['travellers']);
    final docs = _listOfMaps(ticket['documents']);

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => SafeArea(
        child: Container(
          constraints: const BoxConstraints(maxHeight: 560),
          padding: const EdgeInsets.fromLTRB(22, 18, 22, 24),
          decoration: const BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
          ),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.confirmation_number_rounded,
                        color: AppColors.teal),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        ticket['productType'] == 'FLIGHT'
                            ? 'Electronic Flight Ticket'
                            : 'Accommodation Voucher',
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                    ),
                    Chip(label: Text('${ticket['ticketStatus']}')),
                  ],
                ),
                const SizedBox(height: 12),
                SurfaceCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Casova Reference: ${ticket['publicReference']}',
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                      if (ticket['pnr'] != null)
                        Text('Supplier PNR / Conf: ${ticket['pnr']}',
                            style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                color: AppColors.teal)),
                      Text(
                          'Status: ${ticket['bookingStatus']} · Payment: ${ticket['paymentStatus']}'),
                      Text(
                          'Total Paid: ${_money(ticket['totalMinor'], '${ticket['currency']}')}'),
                    ],
                  ),
                ),
                if (travellers.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  SectionHeading(title: 'Travellers'),
                  const SizedBox(height: 6),
                  ...travellers.map(
                    (t) => Text(
                        '• ${t['givenName'] ?? ''} ${t['familyName'] ?? ''} (${t['dateOfBirth'] ?? ''})'),
                  ),
                ],
                if (segments.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  SectionHeading(title: 'Flight Segments'),
                  const SizedBox(height: 6),
                  ...segments.map(
                    (s) => Padding(
                      padding: const EdgeInsets.only(bottom: 6),
                      child: Text(
                        '${s['origin']} → ${s['destination']} · ${s['marketingCarrier']} ${s['flightNumber']}\nDeparts: ${s['departureAt']} · Arrives: ${s['arrivalAt']}',
                      ),
                    ),
                  ),
                ] else if (itinerary['propertyName'] != null) ...[
                  const SizedBox(height: 12),
                  SectionHeading(title: 'Property Details'),
                  const SizedBox(height: 6),
                  Text('${itinerary['propertyName']}'),
                  if (itinerary['area'] != null) Text('Area: ${itinerary['area']}'),
                  if (itinerary['roomDescription'] != null)
                    Text('${itinerary['roomDescription']}'),
                ],
                if (docs.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  SectionHeading(title: 'Issued Documents'),
                  const SizedBox(height: 6),
                  ...docs.map(
                    (d) => SurfaceCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${d['kind']}: ${d['documentNumber'] ?? 'ISSUED'}',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          Text('Issued: ${d['issuedAt']}',
                              style: Theme.of(context).textTheme.bodySmall),
                        ],
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 14),
                PrimaryActionButton(
                  label: 'Close',
                  icon: Icons.check_rounded,
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _openInvoiceModal(String publicReference) async {
    setState(() => _loading = true);
    final res = await widget.api.getInvoice(publicReference);
    if (!mounted) return;
    setState(() => _loading = false);
    if (!res.isSuccess) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.message ?? 'Unable to load invoice.')),
      );
      return;
    }

    final inv = res.body;
    final customer = inv['customer'] as Map? ?? const {};
    final payment = inv['payment'] as Map? ?? const {};
    final lineItems = _listOfMaps(inv['lineItems']);

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => SafeArea(
        child: Container(
          constraints: const BoxConstraints(maxHeight: 540),
          padding: const EdgeInsets.fromLTRB(22, 18, 22, 24),
          decoration: const BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
          ),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.receipt_long_rounded, color: AppColors.teal),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        '${inv['invoiceNumber'] ?? 'Invoice'}',
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                    ),
                    Chip(label: Text('${inv['status'] ?? 'PAID'}')),
                  ],
                ),
                const SizedBox(height: 12),
                SurfaceCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Customer: ${customer['name'] ?? 'Traveler'}'),
                      Text('Email: ${customer['email'] ?? ''}'),
                      Text('Booking Ref: ${inv['bookingReference']}'),
                      if (inv['pnr'] != null) Text('PNR / Conf: ${inv['pnr']}'),
                      Text('Payment: ${payment['method'] ?? 'Card'}'),
                      if (payment['transactionReference'] != null)
                        Text('Txn ID: ${payment['transactionReference']}'),
                      Text('Issued: ${inv['issuedAt']}'),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                ...lineItems.map(
                  (li) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: SurfaceCard(
                      child: Row(
                        children: [
                          Expanded(child: Text('${li['description']}')),
                          const SizedBox(width: 10),
                          Text(
                            '${li['formattedAmount']}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              color: AppColors.teal,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'Total Paid: ${inv['formattedTotal']}',
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    color: AppColors.teal,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                if (inv['verificationHash'] != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    'Verification SHA-256: ${inv['verificationHash']}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
                const SizedBox(height: 14),
                PrimaryActionButton(
                  label: 'Done',
                  icon: Icons.check_rounded,
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _cancelBooking(String publicReference) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Cancel booking?'),
        content: Text(
          'Cancel $publicReference and automatically void/refund eligible Visa payments with the supplier?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Keep booking'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Cancel & refund'),
          ),
        ],
      ),
    );
    if (confirm != true || !mounted) return;
    setState(() => _loading = true);
    final res = await widget.api.cancelBooking(publicReference);
    if (!mounted) return;
    setState(() => _loading = false);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.isSuccess
              ? 'Booking $publicReference status: ${res.body['bookingStatus']}'
              : (res.message ?? 'Cancellation could not complete.'),
        ),
      ),
    );
    await _refresh();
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
    final checkoutUrl = res.body['order']?['checkoutUrl'] as String?;
    if (checkoutUrl != null && checkoutUrl.isNotEmpty) {
      await _launchCheckout(checkoutUrl);
    }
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

  Future<void> _syncServicePayment(String bookingReference) async {
    setState(() => _loading = true);
    final res = await widget.api.syncServiceOrderPayment(bookingReference);
    if (!mounted) return;
    setState(() => _loading = false);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.isSuccess
              ? 'Service $bookingReference: ${res.body['order']?['status']} (${res.body['order']?['paymentStatus']})'
              : (res.message ?? 'Unable to sync service payment.'),
        ),
      ),
    );
    await _refresh();
  }

  List<Map<String, dynamic>> _listOfMaps(Object? raw) => raw is List
      ? raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
      : const [];

  String _money(Object? minorValue, String currency) {
    final minor = BigInt.tryParse('$minorValue');
    if (minor == null || currency.isEmpty) return '—';
    final major = minor ~/ BigInt.from(100);
    final fraction = (minor.abs() % BigInt.from(100)).toString().padLeft(2, '0');
    return '$currency $major.$fraction';
  }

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
              ..._bookings.map((b) {
                final ref = '${b['publicReference']}';
                final status = '${b['bookingStatus']}';
                final checkoutUrl = b['checkoutUrl'] as String?;
                final canCancel =
                    status != 'CANCELLED' &&
                    status != 'CANCEL_PENDING' &&
                    status != 'FAILED';
                final docs = (b['documents'] as List?) ?? const [];
                return Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: SurfaceCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                ref,
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                            ),
                            Chip(label: Text(status)),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                            'Supplier: ${b['supplier']} · Payment: ${b['paymentStatus']} · Ticket: ${b['ticketStatus']}'),
                        if (b['supplierReference'] != null)
                          Text('PNR / Conf: ${b['supplierReference']}'),
                        const SizedBox(height: 4),
                        Text(
                          'Total: ${_money(b['totalMinor'], '${b['currency']}')}',
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            color: AppColors.teal,
                          ),
                        ),
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            if (status == 'AWAITING_PAYMENT' &&
                                checkoutUrl != null &&
                                checkoutUrl.isNotEmpty)
                              FilledButton.icon(
                                onPressed: () => _launchCheckout(checkoutUrl),
                                icon: const Icon(Icons.credit_card_rounded, size: 16),
                                label: Text(strings.text('pay_with_card')),
                              ),
                            if (status == 'AWAITING_PAYMENT' ||
                                status == 'PAYMENT_AUTHORIZED')
                              FilledButton.tonalIcon(
                                onPressed: () => _syncPayment(ref),
                                icon: const Icon(Icons.verified_rounded, size: 16),
                                label: Text(strings.text('verify_payment')),
                              ),
                            if (status == 'CONFIRMED' ||
                                b['ticketStatus'] == 'ISSUED' ||
                                docs.isNotEmpty) ...[
                              FilledButton.icon(
                                onPressed: () => _openTicketPass(ref),
                                icon: const Icon(
                                    Icons.confirmation_number_outlined,
                                    size: 16),
                                label: Text(strings.text('view_eticket')),
                              ),
                              FilledButton.tonalIcon(
                                onPressed: () => _openInvoiceModal(ref),
                                icon: const Icon(Icons.receipt_long_outlined,
                                    size: 16),
                                label: Text(strings.text('view_invoice')),
                              ),
                            ],
                            if (canCancel)
                              OutlinedButton(
                                onPressed: () => _cancelBooking(ref),
                                child: Text(strings.text('cancel_refund')),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }),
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
              ..._serviceOrders.map((o) {
                final srvRef = '${o['bookingReference']}';
                final checkoutUrl = o['checkoutUrl'] as String?;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: SurfaceCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text('${o['serviceCode']} · $srvRef'),
                            ),
                            Chip(label: Text('${o['status']}')),
                          ],
                        ),
                        Text('Payment: ${o['paymentStatus'] ?? 'REQUESTED'}'),
                        if (checkoutUrl != null && checkoutUrl.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 8,
                            children: [
                              FilledButton.tonal(
                                onPressed: () => _launchCheckout(checkoutUrl),
                                child: Text(strings.text('pay_with_card')),
                              ),
                              OutlinedButton(
                                onPressed: () => _syncServicePayment(srvRef),
                                child: const Text('Verify'),
                              ),
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                );
              }),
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
                            child: const Text('Order / Pay'),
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
