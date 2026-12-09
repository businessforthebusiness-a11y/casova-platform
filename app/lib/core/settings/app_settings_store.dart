import 'dart:convert';

import 'package:flutter/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'travel_market.dart';

class SavedAppSettings {
  const SavedAppSettings({
    required this.locale,
    required this.market,
    required this.currency,
    required this.destinationKey,
    this.onboardingSeen = false,
    this.universityName,
    this.universityLat,
    this.universityLon,
    this.authToken,
    this.authRefreshToken,
    this.authEmail,
    this.authDisplayName,
    this.customApiBaseUrl,
    this.completedChecklistIds = const [],
  });

  final Locale locale;
  final String market;
  final String currency;
  final String? destinationKey;
  final bool onboardingSeen;
  final String? universityName;
  final double? universityLat;
  final double? universityLon;
  final String? authToken;
  final String? authRefreshToken;
  final String? authEmail;
  final String? authDisplayName;
  final String? customApiBaseUrl;
  final List<String> completedChecklistIds;
}

class AppSettingsStore {
  AppSettingsStore({SharedPreferencesAsync? preferences})
    : _preferences = preferences ?? SharedPreferencesAsync();

  final SharedPreferencesAsync _preferences;

  Future<SavedAppSettings> load(Locale deviceLocale) async {
    final localeCode = await _preferences.getString('locale');
    final marketCode = await _preferences.getString('market');
    final defaultMarket = TravelMarket.forLocale(deviceLocale);
    final locale = AppStringsLocale.fromCode(localeCode) ?? deviceLocale;
    final market = TravelMarket.fromCode(marketCode ?? defaultMarket.code);
    final checklistRaw = await _preferences.getString('checklist_done');
    var checklistIds = <String>[];
    if (checklistRaw != null && checklistRaw.isNotEmpty) {
      try {
        checklistIds = (jsonDecode(checklistRaw) as List).whereType<String>().toList();
      } catch (_) {}
    }

    return SavedAppSettings(
      locale: locale,
      market: market.code,
      currency:
          await _preferences.getString('currency') ?? market.defaultCurrency,
      destinationKey: await _preferences.getString('destination'),
      onboardingSeen: await _preferences.getBool('onboarding_seen') ?? false,
      universityName: await _preferences.getString('university_name'),
      universityLat: await _preferences.getDouble('university_lat'),
      universityLon: await _preferences.getDouble('university_lon'),
      authToken: await _preferences.getString('auth_token'),
      authRefreshToken: await _preferences.getString('auth_refresh_token'),
      authEmail: await _preferences.getString('auth_email'),
      authDisplayName: await _preferences.getString('auth_display_name'),
      customApiBaseUrl: await _preferences.getString('api_base_url'),
      completedChecklistIds: checklistIds,
    );
  }

  Future<void> save(SavedAppSettings settings) async {
    await _preferences.setString('locale', settings.locale.languageCode);
    await _preferences.setString('market', settings.market);
    await _preferences.setString('currency', settings.currency);
    await _preferences.setBool('onboarding_seen', settings.onboardingSeen);
    await _preferences.setString(
      'checklist_done',
      jsonEncode(settings.completedChecklistIds),
    );
    if (settings.destinationKey == null) {
      await _preferences.remove('destination');
    } else {
      await _preferences.setString('destination', settings.destinationKey!);
    }
    if (settings.universityName == null) {
      await _preferences.remove('university_name');
      await _preferences.remove('university_lat');
      await _preferences.remove('university_lon');
    } else {
      await _preferences.setString('university_name', settings.universityName!);
      if (settings.universityLat != null) {
        await _preferences.setDouble('university_lat', settings.universityLat!);
      }
      if (settings.universityLon != null) {
        await _preferences.setDouble('university_lon', settings.universityLon!);
      }
    }
    if (settings.authToken == null) {
      await _preferences.remove('auth_token');
      await _preferences.remove('auth_refresh_token');
      await _preferences.remove('auth_email');
      await _preferences.remove('auth_display_name');
    } else {
      await _preferences.setString('auth_token', settings.authToken!);
      if (settings.authRefreshToken != null) {
        await _preferences.setString(
          'auth_refresh_token',
          settings.authRefreshToken!,
        );
      }
      if (settings.authEmail != null) {
        await _preferences.setString('auth_email', settings.authEmail!);
      }
      if (settings.authDisplayName != null) {
        await _preferences.setString(
          'auth_display_name',
          settings.authDisplayName!,
        );
      }
    }
    if (settings.customApiBaseUrl == null ||
        settings.customApiBaseUrl!.trim().isEmpty) {
      await _preferences.remove('api_base_url');
    } else {
      await _preferences.setString('api_base_url', settings.customApiBaseUrl!);
    }
  }
}

class AppStringsLocale {
  static Locale? fromCode(String? code) => switch (code) {
    'en' => const Locale('en'),
    'ar' => const Locale('ar'),
    'fr' => const Locale('fr'),
    'it' => const Locale('it'),
    _ => null,
  };
}
