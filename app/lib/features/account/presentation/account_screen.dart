import 'package:flutter/material.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/network/backend_api_client.dart';
import '../../../core/settings/market_picker_sheet.dart';
import '../../../core/settings/travel_market.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/product_widgets.dart';

const _firebaseWebApiKey = String.fromEnvironment('FIREBASE_WEB_API_KEY');

class AccountScreen extends StatefulWidget {
  const AccountScreen({
    required this.locale,
    required this.marketCode,
    required this.currencyCode,
    required this.api,
    required this.authEmail,
    required this.onAuthChanged,
    required this.onChangeLocale,
    required this.onChangeMarket,
    required this.onChangeCurrency,
    required this.onChangeApiBaseUrl,
    super.key,
  });

  final Locale locale;
  final String marketCode;
  final String currencyCode;
  final BackendApiClient api;
  final String? authEmail;
  final void Function(String? token, String? email) onAuthChanged;
  final ValueChanged<Locale> onChangeLocale;
  final ValueChanged<String> onChangeMarket;
  final ValueChanged<String> onChangeCurrency;
  final ValueChanged<String> onChangeApiBaseUrl;

  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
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
      builder: (context) => _SelectionSheet(
        title: strings.text('currency'),
        options: [
          _SelectionOption(
            'EUR',
            strings.text('currency_eur'),
            Icons.euro_rounded,
          ),
          _SelectionOption(
            'GBP',
            strings.text('currency_gbp'),
            Icons.currency_pound_rounded,
          ),
        ],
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

  Future<void> _openAuthDialog(AppStrings strings) async {
    if (_firebaseWebApiKey.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Pass --dart-define=FIREBASE_WEB_API_KEY=... at build time to enable Firebase email auth.',
          ),
        ),
      );
      return;
    }

    final emailCtrl = TextEditingController();
    final passCtrl = TextEditingController();
    var isSignUp = false;

    await showDialog<void>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text(
            isSignUp ? strings.text('sign_up') : strings.text('sign_in'),
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: emailCtrl,
                keyboardType: TextInputType.emailAddress,
                decoration: InputDecoration(labelText: strings.text('email')),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: passCtrl,
                obscureText: true,
                decoration: InputDecoration(labelText: strings.text('password')),
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: () => setDialogState(() => isSignUp = !isSignUp),
                child: Text(
                  isSignUp
                      ? 'Already have an account? Sign in'
                      : 'Need an account? Create one',
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: Text(strings.text('close')),
            ),
            FilledButton(
              onPressed: () async {
                final res = await widget.api.firebaseSignInWithPassword(
                  webApiKey: _firebaseWebApiKey,
                  email: emailCtrl.text.trim(),
                  password: passCtrl.text,
                  signUp: isSignUp,
                );
                if (!context.mounted) return;
                final token = res.body['idToken'] as String?;
                if (res.isSuccess && token != null) {
                  widget.onAuthChanged(token, emailCtrl.text.trim());
                  await widget.api.getMe();
                  if (context.mounted) Navigator.of(context).pop();
                } else {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(res.message ?? 'Authentication failed.'),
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

  Future<void> _openFavorites(AppStrings strings) async {
    if (widget.api.authToken == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Sign in to view saved favorites.')),
      );
      return;
    }
    final res = await widget.api.listFavorites();
    if (!mounted) return;
    final items = (res.body['favorites'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        const [];
    await showModalBottomSheet<void>(
      context: context,
      builder: (context) => Padding(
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
                  subtitle: Text('${item['supplier']} · ${item['currency']} ${(int.tryParse('${item['totalMinor']}') ?? 0) / 100}'),
                ),
              ),
          ],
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
    final items = (res.body['alerts'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        const [];
    await showModalBottomSheet<void>(
      context: context,
      builder: (context) => Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              strings.text('alerts_title'),
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 12),
            if (items.isEmpty)
              const Text('No active price alerts.')
            else
              ...items.map(
                (a) => ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    '${a['kind']} · ${a['city'] ?? '${a['origin']} → ${a['destination']}'}',
                  ),
                  subtitle: Text(
                    'Target <= ${a['currency']} ${(int.tryParse('${a['targetMaxMinor']}') ?? 0) / 100}',
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _openSupport(AppStrings strings) async {
    if (widget.api.authToken == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Sign in to open a support ticket.')),
      );
      return;
    }
    final subjectCtrl = TextEditingController();
    final msgCtrl = TextEditingController();
    await showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(strings.text('support_title')),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: subjectCtrl,
              decoration: const InputDecoration(labelText: 'Subject'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: msgCtrl,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'How can we help?'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: Text(strings.text('close')),
          ),
          FilledButton(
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
              Navigator.of(context).pop();
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text(
                    res.isSuccess
                        ? 'Support ticket created.'
                        : (res.message ?? 'Could not create ticket.'),
                  ),
                ),
              );
            },
            child: const Text('Send'),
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
                                ? widget.authEmail!
                                : strings.text('account_guest_title'),
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 4),
                          Text(
                            signedIn
                                ? 'Firebase OIDC verified account'
                                : strings.text('account_guest_detail'),
                            style: Theme.of(context).textTheme.bodyMedium,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                if (signedIn)
                  OutlinedButton.icon(
                    onPressed: () => widget.onAuthChanged(null, null),
                    icon: const Icon(Icons.logout_rounded),
                    label: Text(strings.text('sign_out')),
                  )
                else
                  PrimaryActionButton(
                    label: strings.text('sign_in'),
                    icon: Icons.login_rounded,
                    onPressed: () => _openAuthDialog(strings),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          _SettingsRow(
            icon: Icons.bookmark_outline_rounded,
            title: strings.text('favorites_title'),
            onTap: () => _openFavorites(strings),
          ),
          const SizedBox(height: 8),
          _SettingsRow(
            icon: Icons.notifications_active_outlined,
            title: strings.text('alerts_title'),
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
            value: strings.text(
              widget.currencyCode == 'GBP' ? 'currency_gbp' : 'currency_eur',
            ),
            onTap: () => _chooseCurrency(strings),
          ),
          const SizedBox(height: 8),
          _SettingsRow(
            icon: Icons.support_agent_rounded,
            title: strings.text('help'),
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
