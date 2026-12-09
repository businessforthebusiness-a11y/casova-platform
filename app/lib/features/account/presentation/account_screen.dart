import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/auth/casova_auth_service.dart';
import '../../../core/localization/app_strings.dart';
import '../../../core/network/backend_api_client.dart';
import '../../../core/settings/market_picker_sheet.dart';
import '../../../core/settings/travel_market.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/product_widgets.dart';

class AccountScreen extends StatefulWidget {
  const AccountScreen({
    required this.locale,
    required this.marketCode,
    required this.currencyCode,
    required this.api,
    required this.authService,
    required this.authEmail,
    this.authDisplayName,
    this.destinationKey,
    this.universityName,
    this.completedChecklistCount = 0,
    this.cloudCounts,
    required this.onAuthChanged,
    required this.onChangeLocale,
    required this.onChangeMarket,
    required this.onChangeCurrency,
    required this.onChangeApiBaseUrl,
    this.onSyncAccount,
    super.key,
  });

  final Locale locale;
  final String marketCode;
  final String currencyCode;
  final BackendApiClient api;
  final CasovaAuthService authService;
  final String? authEmail;
  final String? authDisplayName;
  final String? destinationKey;
  final String? universityName;
  final int completedChecklistCount;
  final Map<String, dynamic>? cloudCounts;
  final Future<void> Function(
    String? token,
    String? refreshToken,
    String? email,
    String? displayName,
  ) onAuthChanged;
  final ValueChanged<Locale> onChangeLocale;
  final ValueChanged<String> onChangeMarket;
  final ValueChanged<String> onChangeCurrency;
  final ValueChanged<String> onChangeApiBaseUrl;
  final Future<void> Function()? onSyncAccount;

  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  bool _authBusy = false;

  Future<void> _chooseLanguage(AppStrings strings) async {
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (context) => _SelectionSheet(
        title: strings.text('select_language'),
        options: [
          _SelectionOption(
            const Locale('en'),
            strings.text('english'),
            Icons.language_rounded,
          ),
          _SelectionOption(
            const Locale('ar'),
            strings.text('arabic'),
            Icons.translate_rounded,
          ),
          _SelectionOption(
            const Locale('fr'),
            strings.text('french'),
            Icons.language_rounded,
          ),
          _SelectionOption(
            const Locale('it'),
            strings.text('italian'),
            Icons.language_rounded,
          ),
        ],
        selected: widget.locale,
        onSelected: (value) {
          Navigator.of(context).pop();
          widget.onChangeLocale(value as Locale);
        },
      ),
    );
  }

  Future<void> _chooseCurrency(AppStrings strings) async {
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (context) => _SelectionSheet(
        title: strings.text('currency'),
        options: supportedGlobalCurrencies
            .map(
              (code) => _SelectionOption(
                code,
                switch (code) {
                  'EUR' => strings.text('currency_eur'),
                  'GBP' => strings.text('currency_gbp'),
                  'USD' => 'US Dollar (USD)',
                  'EGP' => 'Egyptian Pound (EGP)',
                  'AED' => 'UAE Dirham (AED)',
                  'SAR' => 'Saudi Riyal (SAR)',
                  'QAR' => 'Qatari Riyal (QAR)',
                  'KWD' => 'Kuwaiti Dinar (KWD)',
                  'BHD' => 'Bahraini Dinar (BHD)',
                  'OMR' => 'Omani Rial (OMR)',
                  'CHF' => 'Swiss Franc (CHF)',
                  'TRY' => 'Turkish Lira (TRY)',
                  'CAD' => 'Canadian Dollar (CAD)',
                  'JPY' => 'Japanese Yen (JPY)',
                  _ => code,
                },
                code == 'EUR'
                    ? Icons.euro_rounded
                    : code == 'GBP'
                        ? Icons.currency_pound_rounded
                        : Icons.attach_money_rounded,
              ),
            )
            .toList(growable: false),
        selected: widget.currencyCode,
        onSelected: (value) {
          widget.onChangeCurrency(value as String);
          Navigator.of(context).pop();
        },
      ),
    );
  }

  Future<void> _chooseMarket(AppStrings strings) async {
    final market = await MarketPickerSheet.show(
      context,
      strings: strings,
      selectedMarket: widget.marketCode,
    );
    if (market != null) widget.onChangeMarket(market);
  }

  Future<void> _signInWithGoogle() async {
    if (!widget.authService.isConfigured) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Firebase web API key is missing in this build (--dart-define=FIREBASE_WEB_API_KEY=...).',
          ),
        ),
      );
      return;
    }
    setState(() => _authBusy = true);
    try {
      final session = await widget.authService.signInWithGoogle();
      if (!mounted) return;
      if (session == null) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Google sign-in was cancelled.')),
        );
        return;
      }
      await widget.onAuthChanged(
        session.idToken,
        session.refreshToken,
        session.email,
        session.displayName,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Signed in as ${session.displayName ?? session.email ?? 'Google User'}',
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Google sign-in error: $error')),
      );
    } finally {
      if (mounted) setState(() => _authBusy = false);
    }
  }

  Future<void> _openAuthDialog(AppStrings strings) async {
    if (!widget.authService.isConfigured) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Pass --dart-define=FIREBASE_WEB_API_KEY=... at build time to enable Firebase auth.',
          ),
        ),
      );
      return;
    }

    final nameCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    final passCtrl = TextEditingController();
    var isSignUp = false;
    var dialogBusy = false;

    await showDialog<void>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text(
            isSignUp ? strings.text('sign_up') : strings.text('sign_in'),
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                FilledButton.tonalIcon(
                  onPressed: dialogBusy
                      ? null
                      : () async {
                          Navigator.of(context).pop();
                          await _signInWithGoogle();
                        },
                  icon: const Icon(Icons.g_mobiledata_rounded, size: 26),
                  label: Text(strings.text('continue_with_google')),
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Row(
                    children: [
                      Expanded(child: Divider()),
                      Padding(
                        padding: EdgeInsets.symmetric(horizontal: 10),
                        child: Text('or with email'),
                      ),
                      Expanded(child: Divider()),
                    ],
                  ),
                ),
                if (isSignUp) ...[
                  TextField(
                    controller: nameCtrl,
                    decoration: InputDecoration(
                      labelText: strings.text('display_name_label'),
                    ),
                  ),
                  const SizedBox(height: 10),
                ],
                TextField(
                  controller: emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  decoration: InputDecoration(labelText: strings.text('email')),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: passCtrl,
                  obscureText: true,
                  decoration:
                      InputDecoration(labelText: strings.text('password')),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    TextButton(
                      onPressed: () =>
                          setDialogState(() => isSignUp = !isSignUp),
                      child: Text(
                        isSignUp ? 'Have an account? Sign in' : 'Create account',
                      ),
                    ),
                    const Spacer(),
                    if (!isSignUp)
                      TextButton(
                        onPressed: () async {
                          final email = emailCtrl.text.trim();
                          if (!email.contains('@')) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text('Enter your email first.'),
                              ),
                            );
                            return;
                          }
                          final r = await widget.api.firebaseSendPasswordReset(
                            webApiKey: casovaFirebaseApiKey,
                            email: email,
                          );
                          if (!context.mounted) return;
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(
                                r.isSuccess
                                    ? 'Password reset link sent to $email.'
                                    : (r.message ?? 'Reset failed.'),
                              ),
                            ),
                          );
                        },
                        child: Text(strings.text('forgot_password')),
                      ),
                  ],
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: Text(strings.text('close')),
            ),
            FilledButton(
              onPressed: dialogBusy
                  ? null
                  : () async {
                      setDialogState(() => dialogBusy = true);
                      final email = emailCtrl.text.trim();
                      final displayName = nameCtrl.text.trim();
                      final res = await widget.api.firebaseSignInWithPassword(
                        webApiKey: casovaFirebaseApiKey,
                        email: email,
                        password: passCtrl.text,
                        signUp: isSignUp,
                      );
                      if (!context.mounted) return;
                      var token = res.body['idToken'] as String?;
                      final refresh = res.body['refreshToken'] as String?;
                      final returnedName = res.body['displayName'] as String?;
                      if (res.isSuccess && token != null) {
                        if (isSignUp && displayName.isNotEmpty) {
                          final upd = await widget.api.firebaseUpdateProfile(
                            webApiKey: casovaFirebaseApiKey,
                            idToken: token,
                            displayName: displayName,
                          );
                          if (upd.isSuccess && upd.body['idToken'] is String) {
                            token = upd.body['idToken'] as String;
                          }
                        }
                        await widget.onAuthChanged(
                          token,
                          refresh,
                          email,
                          displayName.isNotEmpty ? displayName : returnedName,
                        );
                        if (displayName.isNotEmpty) {
                          await widget.api.updateMe({'displayName': displayName});
                        }
                        if (context.mounted) Navigator.of(context).pop();
                      } else {
                        setDialogState(() => dialogBusy = false);
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content:
                                Text(res.message ?? 'Authentication failed.'),
                          ),
                        );
                      }
                    },
              child: Text(
                isSignUp ? strings.text('sign_up') : strings.text('sign_in'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _openProfileEditor(AppStrings strings) async {
    final nameCtrl = TextEditingController(text: widget.authDisplayName ?? '');
    final phoneCtrl = TextEditingController();
    final meRes = await widget.api.getMe();
    if (meRes.isSuccess) {
      nameCtrl.text =
          '${meRes.body['displayName'] ?? widget.authDisplayName ?? ''}';
      phoneCtrl.text = '${meRes.body['phone'] ?? ''}';
    }
    if (!mounted) return;
    final save = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(strings.text('edit_profile')),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: nameCtrl,
              decoration:
                  InputDecoration(labelText: strings.text('display_name_label')),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: phoneCtrl,
              keyboardType: TextInputType.phone,
              decoration: InputDecoration(labelText: strings.text('phone_label')),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text(strings.text('close')),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(strings.text('done')),
          ),
        ],
      ),
    );
    if (save != true || !mounted) return;
    final updRes = await widget.api.updateMe({
      'displayName': nameCtrl.text.trim(),
      'phone': phoneCtrl.text.trim(),
    });
    if (!mounted) return;
    if (updRes.isSuccess) {
      await widget.onSyncAccount?.call();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Profile synced to your cloud account.')),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(updRes.message ?? 'Could not save profile.')),
      );
    }
  }

  Future<void> _openFavorites(AppStrings strings) async {
    if (widget.api.authToken == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Sign in to view saved favorites.')),
      );
      return;
    }
    final res = await widget.api.listFavorites();
    if (!mounted) return;
    var items = (res.body['favorites'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        [];
    await showModalBottomSheet<void>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setSheetState) => Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                strings.text('favorites_title'),
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 12),
              if (items.isEmpty)
                const Text('No saved offers yet.')
              else
                ...items.map(
                  (item) => ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text('${item['title']}'),
                    subtitle: Text(
                      '${item['supplier']} · ${item['currency']} ${(int.tryParse('${item['totalMinor']}') ?? 0) / 100}',
                    ),
                    trailing: IconButton(
                      icon: const Icon(Icons.delete_outline_rounded),
                      onPressed: () async {
                        await widget.api.removeFavorite('${item['offerId']}');
                        setSheetState(() {
                          items = items
                              .where((x) => x['offerId'] != item['offerId'])
                              .toList();
                        });
                        await widget.onSyncAccount?.call();
                      },
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openAlerts(AppStrings strings) async {
    if (widget.api.authToken == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Sign in to manage price alerts.')),
      );
      return;
    }
    final res = await widget.api.listAlerts();
    if (!mounted) return;
    var items = (res.body['alerts'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        [];
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (context) => StatefulBuilder(
        builder: (context, setSheetState) => Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      strings.text('alerts_title'),
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                  ),
                  FilledButton.tonal(
                    onPressed: () async {
                      final budgetCtrl = TextEditingController(text: '95');
                      final ok = await showDialog<bool>(
                        context: context,
                        builder: (ctx) => AlertDialog(
                          title: const Text('New price alert'),
                          content: TextField(
                            controller: budgetCtrl,
                            keyboardType: TextInputType.number,
                            decoration: InputDecoration(
                              labelText:
                                  'Target price under (${widget.currencyCode}) for ${widget.destinationKey ?? widget.marketCode}',
                            ),
                          ),
                          actions: [
                            TextButton(
                              onPressed: () => Navigator.of(ctx).pop(false),
                              child: const Text('Cancel'),
                            ),
                            FilledButton(
                              onPressed: () => Navigator.of(ctx).pop(true),
                              child: const Text('Add'),
                            ),
                          ],
                        ),
                      );
                      if (ok == true) {
                        final targetMinor =
                            ((double.tryParse(budgetCtrl.text.trim()) ?? 95) *
                                    100)
                                .round();
                        await widget.api.createAlert({
                          'kind': 'STAY',
                          'market': widget.marketCode,
                          if (widget.destinationKey != null)
                            'city': widget.destinationKey,
                          'targetMaxMinor': targetMinor > 0 ? targetMinor : 5000,
                          'currency': widget.currencyCode,
                        });
                        final reloaded = await widget.api.listAlerts();
                        setSheetState(() {
                          items = (reloaded.body['alerts'] as List?)
                                  ?.whereType<Map>()
                                  .map((e) => Map<String, dynamic>.from(e))
                                  .toList() ??
                              [];
                        });
                        await widget.onSyncAccount?.call();
                      }
                    },
                    child: const Text('+ Add'),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              if (items.isEmpty)
                const Text('No active price alerts.')
              else
                ...items.map(
                  (a) => ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      '${a['kind']} · ${a['city'] ?? '${a['origin'] ?? widget.marketCode} → ${a['destination'] ?? ''}'}',
                    ),
                    subtitle: Text(
                      'Target <= ${a['currency']} ${(int.tryParse('${a['targetMaxMinor']}') ?? 0) / 100}',
                    ),
                    trailing: IconButton(
                      icon: const Icon(Icons.delete_outline_rounded),
                      onPressed: () async {
                        await widget.api.deleteAlert('${a['id']}');
                        setSheetState(() {
                          items =
                              items.where((x) => x['id'] != a['id']).toList();
                        });
                        await widget.onSyncAccount?.call();
                      },
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openSupport(AppStrings strings) async {
    if (widget.api.authToken == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Sign in to open support tickets.')),
      );
      return;
    }
    final listRes = await widget.api.listSupportTickets();
    if (!mounted) return;
    var tickets = (listRes.body['tickets'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        [];
    final subjectCtrl = TextEditingController();
    final msgCtrl = TextEditingController();

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (context) => StatefulBuilder(
        builder: (context, setSheetState) => Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            20,
            20,
            MediaQuery.viewInsetsOf(context).bottom + 20,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  strings.text('support_title'),
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                const SizedBox(height: 10),
                if (tickets.isNotEmpty) ...[
                  ...tickets.take(4).map((t) {
                    final msgs = (t['messages'] as List?)
                            ?.whereType<Map>()
                            .map((m) => Map<String, dynamic>.from(m))
                            .toList() ??
                        const [];
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: SurfaceCard(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text('${t['subject']}',
                                      style: const TextStyle(
                                          fontWeight: FontWeight.w700)),
                                ),
                                Chip(label: Text('${t['status']}')),
                              ],
                            ),
                            if (msgs.isNotEmpty)
                              Text('${msgs.last['senderRole']}: ${msgs.last['body']}'),
                          ],
                        ),
                      ),
                    );
                  }),
                  const Divider(height: 18),
                ],
                TextField(
                  controller: subjectCtrl,
                  decoration: const InputDecoration(labelText: 'New ticket subject'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: msgCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(labelText: 'How can we help?'),
                ),
                const SizedBox(height: 10),
                Align(
                  alignment: Alignment.centerRight,
                  child: FilledButton(
                    onPressed: () async {
                      final res = await widget.api.createSupportTicket({
                        'subject': subjectCtrl.text.trim().isEmpty
                            ? 'Relocation assistance'
                            : subjectCtrl.text.trim(),
                        'market': widget.marketCode,
                        'message': msgCtrl.text.trim().isEmpty
                            ? 'Need assistance with my booking/search.'
                            : msgCtrl.text.trim(),
                      });
                      if (!context.mounted) return;
                      if (res.isSuccess) {
                        subjectCtrl.clear();
                        msgCtrl.clear();
                        final reloaded = await widget.api.listSupportTickets();
                        setSheetState(() {
                          tickets = (reloaded.body['tickets'] as List?)
                                  ?.whereType<Map>()
                                  .map((e) => Map<String, dynamic>.from(e))
                                  .toList() ??
                              [];
                        });
                        await widget.onSyncAccount?.call();
                      }
                    },
                    child: const Text('Send message'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _exportMyData() async {
    if (widget.api.authToken == null) return;
    final res = await widget.api.exportPersonalData();
    if (!mounted) return;
    if (!res.isSuccess) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.message ?? 'Export unavailable right now.')),
      );
      return;
    }
    await showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Your Cloud Account Summary'),
        content: Text(
          'Account: ${res.body['user']?['email']}\n'
          'Favorites: ${(res.body['favorites'] as List?)?.length ?? 0}\n'
          'Price alerts: ${(res.body['priceAlerts'] as List?)?.length ?? 0}\n'
          'Inquiries: ${(res.body['housingInquiries'] as List?)?.length ?? 0}\n'
          'Bookings: ${(res.body['bookings'] as List?)?.length ?? 0}\n'
          'Support tickets: ${(res.body['supportTickets'] as List?)?.length ?? 0}',
        ),
        actions: [
          FilledButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  Future<void> _openServerUrlDialog(AppStrings strings) async {
    final ctrl = TextEditingController(text: widget.api.baseUri.toString());
    await showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(strings.text('server_url')),
        content: TextField(
          controller: ctrl,
          decoration: const InputDecoration(
            hintText: 'https://casova-api.vercel.app/api/v1/',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: Text(strings.text('close')),
          ),
          FilledButton(
            onPressed: () {
              widget.onChangeApiBaseUrl(ctrl.text.trim());
              Navigator.of(context).pop();
            },
            child: Text(strings.text('done')),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final signedIn = widget.authEmail != null && widget.api.authToken != null;
    final counts = widget.cloudCounts;

    return ScreenPadding(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ScreenHeading(title: strings.text('account_title')),
          const SizedBox(height: 16),
          SurfaceCard(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    CircleAvatar(
                      radius: 26,
                      backgroundColor: signedIn
                          ? AppColors.paleEmerald
                          : AppColors.paleTeal,
                      child: Icon(
                        signedIn
                            ? Icons.verified_user_rounded
                            : Icons.person_outline_rounded,
                        color: AppColors.teal,
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            signedIn
                                ? (widget.authDisplayName?.isNotEmpty == true
                                    ? widget.authDisplayName!
                                    : widget.authEmail!)
                                : strings.text('account_guest_title'),
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 4),
                          Text(
                            signedIn
                                ? '${widget.authEmail} · Checklist ${widget.completedChecklistCount}/4'
                                : strings.text('account_guest_detail'),
                            style: Theme.of(context).textTheme.bodyMedium,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                if (signedIn && counts != null) ...[
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      Chip(label: Text('Bookings: ${counts['bookings'] ?? 0}')),
                      Chip(label: Text('Saved: ${counts['favorites'] ?? 0}')),
                      Chip(label: Text('Alerts: ${counts['alerts'] ?? 0}')),
                      Chip(label: Text('Inquiries: ${counts['inquiries'] ?? 0}')),
                    ],
                  ),
                ],
                const SizedBox(height: 14),
                if (signedIn)
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      FilledButton.tonalIcon(
                        onPressed: () => _openProfileEditor(strings),
                        icon: const Icon(Icons.edit_outlined, size: 18),
                        label: Text(strings.text('edit_profile')),
                      ),
                      OutlinedButton.icon(
                        onPressed: _exportMyData,
                        icon: const Icon(Icons.cloud_done_outlined, size: 18),
                        label: const Text('My data'),
                      ),
                      OutlinedButton.icon(
                        onPressed: () async {
                          await widget.authService.signOut();
                          await widget.onAuthChanged(null, null, null, null);
                        },
                        icon: const Icon(Icons.logout_rounded, size: 18),
                        label: Text(strings.text('sign_out')),
                      ),
                    ],
                  )
                else
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      FilledButton.tonalIcon(
                        onPressed: _authBusy ? null : _signInWithGoogle,
                        icon: const Icon(Icons.g_mobiledata_rounded, size: 28),
                        label: Text(strings.text('continue_with_google')),
                      ),
                      const SizedBox(height: 10),
                      PrimaryActionButton(
                        label: '${strings.text('sign_in')} / ${strings.text('sign_up')}',
                        icon: Icons.login_rounded,
                        onPressed: _authBusy ? null : () => _openAuthDialog(strings),
                      ),
                    ],
                  ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          _SettingsRow(
            icon: Icons.bookmark_outline_rounded,
            title: strings.text('favorites_title'),
            value: counts != null ? '${counts['favorites'] ?? 0}' : null,
            onTap: () => _openFavorites(strings),
          ),
          const SizedBox(height: 8),
          _SettingsRow(
            icon: Icons.notifications_active_outlined,
            title: strings.text('alerts_title'),
            value: counts != null ? '${counts['alerts'] ?? 0}' : null,
            onTap: () => _openAlerts(strings),
          ),
          const SizedBox(height: 8),
          _SettingsRow(
            icon: Icons.translate_rounded,
            title: strings.text('language'),
            value: _languageName(strings),
            onTap: () => _chooseLanguage(strings),
          ),
          const SizedBox(height: 8),
          _SettingsRow(
            icon: Icons.public_rounded,
            title: strings.text('market'),
            value: TravelMarket.fromCode(widget.marketCode).label(strings),
            onTap: () => _chooseMarket(strings),
          ),
          const SizedBox(height: 8),
          _SettingsRow(
            icon: Icons.payments_outlined,
            title: strings.text('currency'),
            value: switch (widget.currencyCode) {
              'GBP' => strings.text('currency_gbp'),
              'EUR' => strings.text('currency_eur'),
              _ => widget.currencyCode,
            },
            onTap: () => _chooseCurrency(strings),
          ),
          const SizedBox(height: 8),
          _SettingsRow(
            icon: Icons.support_agent_rounded,
            title: strings.text('help'),
            value: counts != null ? '${counts['supportTickets'] ?? 0}' : null,
            onTap: () => _openSupport(strings),
          ),
          const SizedBox(height: 8),
          _SettingsRow(
            icon: Icons.dns_outlined,
            title: strings.text('server_url'),
            value: widget.api.baseUri.host,
            onTap: () => _openServerUrlDialog(strings),
          ),
        ],
      ),
    );
  }

  String _languageName(AppStrings strings) =>
      switch (widget.locale.languageCode) {
        'ar' => strings.text('arabic'),
        'fr' => strings.text('french'),
        'it' => strings.text('italian'),
        _ => strings.text('english'),
      };
}

class _SettingsRow extends StatelessWidget {
  const _SettingsRow({
    required this.icon,
    required this.title,
    this.value,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String? value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => SurfaceCard(
    onTap: onTap,
    padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 13),
    child: Row(
      children: [
        IconTile(
          icon: icon,
          size: 40,
          background: AppColors.blueGray,
          foreground: AppColors.ink,
        ),
        const SizedBox(width: 13),
        Expanded(
          child: Text(title, style: Theme.of(context).textTheme.titleMedium),
        ),
        if (value != null) ...[
          Flexible(
            child: Text(
              value!,
              textAlign: TextAlign.end,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          ),
          const SizedBox(width: 7),
        ],
        const Icon(Icons.chevron_right_rounded, color: AppColors.mutedInk),
      ],
    ),
  );
}

class _SelectionOption {
  const _SelectionOption(this.value, this.label, this.icon);

  final Object value;
  final String label;
  final IconData icon;
}

class _SelectionSheet extends StatelessWidget {
  const _SelectionSheet({
    required this.title,
    required this.options,
    required this.selected,
    required this.onSelected,
  });

  final String title;
  final List<_SelectionOption> options;
  final Object selected;
  final ValueChanged<Object> onSelected;

  @override
  Widget build(BuildContext context) => SafeArea(
    child: Container(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
      decoration: const BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.vertical(top: Radius.circular(26)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 10),
          ...options.map(
            (option) => Material(
              color: AppColors.surface,
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(option.icon, color: AppColors.teal),
                title: Text(option.label),
                trailing: option.value == selected
                    ? const Icon(
                        Icons.check_circle_rounded,
                        color: AppColors.teal,
                      )
                    : null,
                onTap: () => onSelected(option.value),
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
