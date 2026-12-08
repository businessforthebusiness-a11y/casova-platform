import 'dart:math';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/network/backend_api_client.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/product_widgets.dart';

enum OfferDetailKind { flight, stay }

class OfferDetailScreen extends StatefulWidget {
  const OfferDetailScreen({
    required this.offer,
    required this.kind,
    required this.currency,
    required this.api,
    this.nights,
    this.citySlug,
    this.checkIn,
    this.checkOut,
    super.key,
  });

  final Map<String, dynamic> offer;
  final OfferDetailKind kind;
  final String currency;
  final BackendApiClient api;
  final int? nights;
  final String? citySlug;
  final String? checkIn;
  final String? checkOut;

  @override
  State<OfferDetailScreen> createState() => _OfferDetailScreenState();
}

class _OfferDetailScreenState extends State<OfferDetailScreen> {
  bool _busy = false;
  final _messageController = TextEditingController();
  final _givenNameController = TextEditingController();
  final _familyNameController = TextEditingController();
  final _dobController = TextEditingController(text: '2003-05-14');

  @override
  void dispose() {
    _messageController.dispose();
    _givenNameController.dispose();
    _familyNameController.dispose();
    _dobController.dispose();
    super.dispose();
  }

  String _money(Object? minorValue, String currency) {
    final minor = BigInt.tryParse('$minorValue');
    if (minor == null || currency.isEmpty) return '—';
    final negative = minor.isNegative;
    final absolute = minor.abs();
    final major = absolute ~/ BigInt.from(100);
    final fraction = (absolute % BigInt.from(100)).toString().padLeft(2, '0');
    return '${negative ? '-' : ''}$currency $major.$fraction';
  }

  Future<void> _saveFavorite() async {
    if (widget.api.authToken == null) {
      _showSnack('Sign in from Account tab to save favorites.');
      return;
    }
    setState(() => _busy = true);
    final offer = widget.offer;
    final total = BigInt.tryParse('${offer['totalAmountMinor']}') ?? BigInt.zero;
    final res = await widget.api.saveFavorite({
      'kind': widget.kind == OfferDetailKind.flight ? 'FLIGHT' : 'STAY',
      'offerId': '${offer['id']}',
      'supplier': '${offer['supplier']}',
      'title': widget.kind == OfferDetailKind.flight
          ? '${offer['supplier']} flight'
          : '${offer['propertyName']}',
      if (widget.citySlug != null) 'city': widget.citySlug,
      'currency': widget.currency,
      'totalMinor': total.toInt(),
      'snapshotJson': offer,
    });
    if (!mounted) return;
    setState(() => _busy = false);
    _showSnack(
      res.isSuccess ? 'Saved to Favorites.' : (res.message ?? 'Save failed.'),
    );
  }

  Future<void> _openExternalUrl(String url) async {
    final uri = Uri.tryParse(url);
    if (uri == null) return;
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  Future<void> _submitInquiry() async {
    if (widget.api.authToken == null) {
      _showSnack('Sign in from Account tab to send a landlord inquiry.');
      return;
    }
    final offer = widget.offer;
    final total = BigInt.tryParse('${offer['totalAmountMinor']}') ?? BigInt.zero;
    setState(() => _busy = true);
    final res = await widget.api.createInquiry({
      'offerId': '${offer['supplierOfferId']}',
      'supplier': '${offer['supplier']}',
      'propertyName': '${offer['propertyName'] ?? 'Property'}',
      'city': widget.citySlug ?? 'paris',
      'checkIn': widget.checkIn ?? '2027-09-01',
      'checkOut': widget.checkOut ?? '2027-09-30',
      'guests': 1,
      'currency': widget.currency,
      'estimatedTotalMinor': total.toInt(),
      'message': _messageController.text.trim().isEmpty
          ? 'Interested in moving in on these dates.'
          : _messageController.text.trim(),
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (res.isSuccess) {
      _showSnack('Application submitted! Check Trips > Housing inquiries.');
    } else {
      _showSnack(res.message ?? 'Could not submit application.');
    }
  }

  Future<void> _lockQuoteAndBook() async {
    if (widget.api.authToken == null) {
      _showSnack('Sign in from Account tab to complete checkout.');
      return;
    }
    final offer = widget.offer;
    setState(() => _busy = true);
    final quoteRes = await widget.api.createQuote({
      'productType': widget.kind == OfferDetailKind.flight ? 'FLIGHT' : 'LODGING',
      'supplier': '${offer['supplier']}',
      'supplierOfferId': '${offer['supplierOfferId']}',
      if (int.tryParse('${offer['totalAmountMinor']}') != null)
        'expectedTotalMinor': int.parse('${offer['totalAmountMinor']}'),
    });
    if (!mounted) return;
    if (!quoteRes.isSuccess) {
      setState(() => _busy = false);
      _showSnack(quoteRes.message ?? 'Live reprice unavailable.');
      return;
    }

    final quoteId = quoteRes.body['quoteId'] as String?;
    if (quoteId == null) {
      setState(() => _busy = false);
      _showSnack('Quote did not return a quoteId.');
      return;
    }

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Confirm verified total'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Supplier base: ${_money(quoteRes.body['supplierBaseMinor'], '${quoteRes.body['currency']}')}',
            ),
            Text(
              'Fees: ${_money(quoteRes.body['mandatoryFeesMinor'], '${quoteRes.body['currency']}')}',
            ),
            Text(
              'Service fee: ${_money(quoteRes.body['platformFeeMinor'], '${quoteRes.body['currency']}')}',
            ),
            const Divider(),
            Text(
              'Final Total: ${_money(quoteRes.body['totalMinor'], '${quoteRes.body['currency']}')}',
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _givenNameController,
              decoration: const InputDecoration(labelText: 'First name'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _familyNameController,
              decoration: const InputDecoration(labelText: 'Last name'),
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
            child: const Text('Authorize & Book'),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) {
      setState(() => _busy = false);
      return;
    }

    final randomKey =
        'casova_${DateTime.now().millisecondsSinceEpoch}_${Random().nextInt(999999)}';
    final bookRes = await widget.api.createBooking({
      'quoteId': quoteId,
      'termsAccepted': true,
      'travellers': [
        {
          'givenName': _givenNameController.text.trim().isEmpty
              ? 'Traveler'
              : _givenNameController.text.trim(),
          'familyName': _familyNameController.text.trim().isEmpty
              ? 'Casova'
              : _familyNameController.text.trim(),
          'dateOfBirth': _dobController.text.trim(),
        },
      ],
    }, randomKey);
    if (!mounted) return;
    setState(() => _busy = false);
    _showSnack(
      bookRes.isSuccess
          ? 'Booking created: ${bookRes.body['publicReference']}'
          : (bookRes.message ?? 'Booking paused: ${bookRes.code}'),
    );
  }

  void _showSnack(String text) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final offer = widget.offer;
    final priced = offer['pricingAvailable'] != false;
    final title = widget.kind == OfferDetailKind.flight
        ? '${(offer['display'] as Map?)?['airline'] ?? offer['supplier']}'
        : '${offer['propertyName'] ?? offer['supplier']}';
    final externalUrl = offer['externalUrl'] as String?;
    final bookingMode = '${offer['bookingMode'] ?? ''}';
    final amenities = (offer['amenities'] as List?)?.whereType<String>().toList() ?? const [];

    return Scaffold(
      appBar: AppBar(
        title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: [
          IconButton(
            onPressed: _busy ? null : _saveFavorite,
            icon: const Icon(Icons.bookmark_add_outlined),
            tooltip: strings.text('save_favorite'),
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SurfaceCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Chip(
                        label: Text('${offer['sourceKind'] ?? offer['supplier']}'),
                        backgroundColor: AppColors.paleTeal,
                      ),
                      const Spacer(),
                      if (priced)
                        Text(
                          _money(offer['totalAmountMinor'], widget.currency),
                          style: Theme.of(context).textTheme.headlineMedium
                              ?.copyWith(color: AppColors.teal),
                        ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (offer['monthlyRentMinor'] != null) ...[
                    _RowLine(
                      strings.text('monthly_rent'),
                      _money(offer['monthlyRentMinor'], widget.currency),
                    ),
                  ],
                  if (offer['depositMinor'] != null) ...[
                    _RowLine(
                      strings.text('deposit_label'),
                      _money(offer['depositMinor'], widget.currency),
                    ),
                  ],
                  if (offer['upfrontMoveInMinor'] != null) ...[
                    _RowLine(
                      strings.text('upfront_total'),
                      _money(offer['upfrontMoveInMinor'], widget.currency),
                    ),
                  ],
                  if (offer['originalCurrency'] != null &&
                      offer['originalTotalMinor'] != null)
                    _RowLine(
                      'Original (${offer['originalCurrency']}) · FX ${offer['fxRateApplied']}',
                      _money(
                        offer['originalTotalMinor'],
                        '${offer['originalCurrency']}',
                      ),
                    ),
                  if (offer['area'] != null)
                    _RowLine('Area', '${offer['area']}'),
                  if (offer['address'] != null)
                    _RowLine('Address', '${offer['address']}'),
                  if (offer['distanceToCenterKm'] != null)
                    _RowLine(
                      'Center distance',
                      '${offer['distanceToCenterKm']} km',
                    ),
                  if (offer['distanceToUniversityKm'] != null)
                    _RowLine(
                      'Campus distance',
                      '${offer['distanceToUniversityKm']} km',
                    ),
                  if (offer['roomDescription'] != null)
                    _RowLine('Details', '${offer['roomDescription']}'),
                  if (offer['baggageSummary'] != null)
                    _RowLine(
                      strings.text('baggage'),
                      '${offer['baggageSummary']}',
                    ),
                  if (offer['cancellationPolicy'] != null)
                    _RowLine(
                      strings.text('cancellation'),
                      '${offer['cancellationPolicy']}',
                    ),
                ],
              ),
            ),
            if (amenities.isNotEmpty) ...[
              const SizedBox(height: 16),
              SectionHeading(title: 'Amenities'),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: amenities.map((a) => Chip(label: Text(a))).toList(),
              ),
            ],
            const SizedBox(height: 18),
            if (bookingMode == 'DIRECT_IN_APP') ...[
              PrimaryActionButton(
                label: strings.text('book_in_app'),
                icon: Icons.verified_user_rounded,
                onPressed: _busy ? null : _lockQuoteAndBook,
              ),
              const SizedBox(height: 12),
            ],
            if (widget.kind == OfferDetailKind.stay) ...[
              TextField(
                controller: _messageController,
                maxLines: 2,
                decoration: const InputDecoration(
                  labelText: 'Note to landlord / residence desk',
                  hintText: 'Arrival month, university & preferred room...',
                ),
              ),
              const SizedBox(height: 10),
              PrimaryActionButton(
                label: strings.text('request_to_book'),
                icon: Icons.send_rounded,
                onPressed: _busy ? null : _submitInquiry,
              ),
              const SizedBox(height: 12),
            ],
            if (externalUrl != null && externalUrl.isNotEmpty) ...[
              SizedBox(
                width: double.infinity,
                height: 50,
                child: OutlinedButton.icon(
                  onPressed: () => _openExternalUrl(externalUrl),
                  icon: const Icon(Icons.open_in_new_rounded),
                  label: Text(strings.text('open_official_site')),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _RowLine extends StatelessWidget {
  const _RowLine(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Text(label, style: Theme.of(context).textTheme.bodyMedium),
        ),
        const SizedBox(width: 12),
        Flexible(
          child: Text(
            value,
            textAlign: TextAlign.end,
            style: Theme.of(context).textTheme.bodyLarge?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ],
    ),
  );
}
