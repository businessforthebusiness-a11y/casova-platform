import 'package:flutter/material.dart';

import '../localization/app_strings.dart';
import '../theme/app_theme.dart';
import 'travel_market.dart';

class MarketPickerSheet extends StatelessWidget {
  const MarketPickerSheet({
    required this.strings,
    required this.selectedMarket,
    super.key,
  });

  final AppStrings strings;
  final String selectedMarket;

  static Future<String?> show(
    BuildContext context, {
    required AppStrings strings,
    required String selectedMarket,
  }) => showModalBottomSheet<String>(
    context: context,
    backgroundColor: Colors.transparent,
    isScrollControlled: true,
    builder: (context) =>
        MarketPickerSheet(strings: strings, selectedMarket: selectedMarket),
  );

  @override
  Widget build(BuildContext context) => SafeArea(
    child: Container(
      constraints: const BoxConstraints(maxHeight: 540),
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
      decoration: const BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.vertical(top: Radius.circular(26)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            strings.text('market'),
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 10),
          Expanded(
            child: ListView(
              children: TravelMarket.values
                  .map(
                    (market) => Material(
                      color: AppColors.surface,
                      child: ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(
                          Icons.public_rounded,
                          color: AppColors.teal,
                        ),
                        title: Text(market.label(strings)),
                        subtitle: Text(
                          '${market.code} · ${market.defaultCurrency}',
                        ),
                        trailing: market.code == selectedMarket
                            ? const Icon(
                                Icons.check_circle_rounded,
                                color: AppColors.teal,
                              )
                            : null,
                        onTap: () => Navigator.of(context).pop(market.code),
                      ),
                    ),
                  )
                  .toList(growable: false),
            ),
          ),
        ],
      ),
    ),
  );
}
