import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

class DetectedUserLocation {
  const DetectedUserLocation({
    required this.detected,
    required this.source,
    required this.countryCode,
    required this.countryName,
    required this.countryNameAr,
    required this.citySlug,
    required this.cityName,
    required this.cityNameAr,
    required this.currency,
    required this.primaryAirport,
    required this.airportName,
    required this.lat,
    required this.lon,
  });

  final bool detected;
  final String source;
  final String countryCode;
  final String countryName;
  final String countryNameAr;
  final String citySlug;
  final String cityName;
  final String cityNameAr;
  final String currency;
  final String primaryAirport;
  final String airportName;
  final double lat;
  final double lon;

  factory DetectedUserLocation.fromJson(Map<String, dynamic> json) =>
      DetectedUserLocation(
        detected: json['detected'] == true,
        source: '${json['source'] ?? 'default'}',
        countryCode: '${json['countryCode'] ?? 'EG'}',
        countryName: '${json['countryName'] ?? 'Egypt'}',
        countryNameAr: '${json['countryNameAr'] ?? 'مصر'}',
        citySlug: '${json['citySlug'] ?? 'cairo'}',
        cityName: '${json['cityName'] ?? 'Cairo'}',
        cityNameAr: '${json['cityNameAr'] ?? 'القاهرة'}',
        currency: '${json['currency'] ?? 'EGP'}',
        primaryAirport: '${json['primaryAirport'] ?? 'CAI'}',
        airportName: '${json['airportName'] ?? 'Cairo (CAI)'}',
        lat: (json['lat'] as num?)?.toDouble() ?? 30.0444,
        lon: (json['lon'] as num?)?.toDouble() ?? 31.2357,
      );
}

class DeviceLocationService {
  DeviceLocationService({http.Client? client}) : _client = client ?? http.Client();

  static const MethodChannel _channel = MethodChannel('casova/location');
  static const String _defaultApiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue:
        'https://casova-edge-gateway.businessforthebusiness.workers.dev/api/v1/',
  );

  final http.Client _client;

  Future<({double lat, double lon})?> _tryNativeGps() async {
    if (kIsWeb) return null;
    try {
      final result = await _channel
          .invokeMapMethod<String, dynamic>('getCurrentPosition')
          .timeout(const Duration(seconds: 7));
      if (result == null) return null;
      final lat = (result['lat'] as num?)?.toDouble();
      final lon = (result['lon'] as num?)?.toDouble();
      if (lat == null || lon == null || !lat.isFinite || !lon.isFinite) {
        return null;
      }
      return (lat: lat, lon: lon);
    } on PlatformException {
      return null;
    } on MissingPluginException {
      return null;
    } on TimeoutException {
      return null;
    } catch (_) {
      return null;
    }
  }

  Future<DetectedUserLocation?> detectLocation({
    bool useGps = true,
    String? customApiBaseUrl,
  }) async {
    final gps = useGps ? await _tryNativeGps() : null;
    final rawBase = (customApiBaseUrl != null && customApiBaseUrl.trim().isNotEmpty)
        ? customApiBaseUrl.trim()
        : _defaultApiBaseUrl;
    final normalizedBase = rawBase.endsWith('/') ? rawBase : '$rawBase/';
    final baseUri = Uri.tryParse(normalizedBase);
    if (baseUri == null) return null;

    final locateUri = baseUri.resolve('catalog/locate').replace(
      queryParameters: gps != null
          ? {'lat': gps.lat.toStringAsFixed(5), 'lon': gps.lon.toStringAsFixed(5)}
          : null,
    );

    try {
      final response = await _client
          .get(locateUri, headers: {'Accept': 'application/json'})
          .timeout(const Duration(seconds: 12));
      if (response.statusCode < 200 || response.statusCode >= 300) {
        return null;
      }
      final body = jsonDecode(response.body);
      if (body is! Map) return null;
      return DetectedUserLocation.fromJson(Map<String, dynamic>.from(body));
    } catch (_) {
      return null;
    }
  }

  void close() => _client.close();
}
