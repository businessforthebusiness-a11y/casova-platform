import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

class ApiResponse {
  const ApiResponse({
    required this.statusCode,
    required this.body,
    this.code,
    this.message,
  });

  final int statusCode;
  final Map<String, dynamic> body;
  final String? code;
  final String? message;

  bool get isSuccess => statusCode >= 200 && statusCode < 300;

  factory ApiResponse.unreachable() =>
      const ApiResponse(statusCode: 0, body: {}, code: 'BACKEND_UNREACHABLE');
}

abstract interface class TravelSearchApi {
  Future<ApiResponse> searchFlights(Map<String, Object?> request);

  Future<ApiResponse> searchHousing(Map<String, Object?> request);
}

class BackendApiClient implements TravelSearchApi {
  BackendApiClient({Uri? baseUri, http.Client? client})
    : _baseUri = _normalizedBaseUri(baseUri ?? _configuredBaseUri()),
      _client = client ?? http.Client();

  Uri _baseUri;
  final http.Client _client;
  String? _authToken;
  Future<String?> Function()? onTokenRefresh;

  Uri get baseUri => _baseUri;
  String? get authToken => _authToken;

  void updateAuthToken(String? token) => _authToken = token;

  void updateBaseUri(Uri uri) => _baseUri = _normalizedBaseUri(uri);

  @override
  Future<ApiResponse> searchFlights(Map<String, Object?> request) =>
      _post('flights/search', request);

  @override
  Future<ApiResponse> searchHousing(Map<String, Object?> request) =>
      _post('housing/search', request);

  Future<ApiResponse> readiness() => _get('health/ready');
  Future<ApiResponse> liveHealth() => _get('health/live');
  Future<void> warmUp() async {
    await _get('health/live').catchError((Object _) => ApiResponse.unreachable());
  }
  Future<ApiResponse> listMarkets() => _get('catalog/markets');
  Future<ApiResponse> searchPlaces(String q) =>
      _get('catalog/places?q=${Uri.encodeComponent(q)}');
  Future<ApiResponse> fxRates() => _get('catalog/fx');
  Future<ApiResponse> weather(String city) => _get('catalog/weather/$city');
  Future<ApiResponse> universities({String? market, String? city, String? q}) {
    final params = <String, String>{};
    if (market != null) params['market'] = market;
    if (city != null) params['city'] = city;
    if (q != null && q.isNotEmpty) params['q'] = q;
    final query = Uri(queryParameters: params).query;
    return _get(
      query.isEmpty ? 'catalog/universities' : 'catalog/universities?$query',
    );
  }

  Future<ApiResponse> getMe() => _get('auth/me');
  Future<ApiResponse> getDashboard() => _get('auth/me/dashboard');
  Future<ApiResponse> updateMe(Map<String, Object?> body) =>
      _patch('auth/me', body);
  Future<ApiResponse> getPlan() => _get('plan');
  Future<ApiResponse> upsertPlan(Map<String, Object?> body) => _put('plan', body);
  Future<ApiResponse> createQuote(Map<String, Object?> body) =>
      _post('quotes', body);
  Future<ApiResponse> createBooking(
    Map<String, Object?> body,
    String idempotencyKey,
  ) => _post('bookings', body, extraHeaders: {'Idempotency-Key': idempotencyKey});
  Future<ApiResponse> listBookings() => _get('bookings');
  Future<ApiResponse> getTicket(String ref) => _get('bookings/$ref/ticket');
  Future<ApiResponse> getInvoice(String ref) => _get('bookings/$ref/invoice');
  Future<ApiResponse> syncBookingPayment(String ref) =>
      _post('bookings/$ref/sync-payment', {});
  Future<ApiResponse> createPartnerListing(Map<String, Object?> body) =>
      _post('partners/listings', body);
  Future<ApiResponse> cancelBooking(String ref) =>
      _post('bookings/$ref/cancel', {});
  Future<ApiResponse> listFavorites() => _get('favorites');
  Future<ApiResponse> saveFavorite(Map<String, Object?> body) =>
      _post('favorites', body);
  Future<ApiResponse> removeFavorite(String offerId) =>
      _delete('favorites/${Uri.encodeComponent(offerId)}');
  Future<ApiResponse> listAlerts() => _get('alerts');
  Future<ApiResponse> createAlert(Map<String, Object?> body) =>
      _post('alerts', body);
  Future<ApiResponse> deleteAlert(String id) => _delete('alerts/$id');
  Future<ApiResponse> listInquiries() => _get('housing/inquiries');
  Future<ApiResponse> createInquiry(Map<String, Object?> body) =>
      _post('housing/inquiries', body);
  Future<ApiResponse> searchRoommates({String? market, String? city}) {
    final params = <String, String>{};
    if (market != null) params['market'] = market;
    if (city != null) params['city'] = city;
    final query = Uri(queryParameters: params).query;
    return _get(query.isEmpty ? 'roommates' : 'roommates?$query');
  }

  Future<ApiResponse> upsertRoommateProfile(Map<String, Object?> body) =>
      _put('roommates/profile', body);
  Future<ApiResponse> sendRoommateIntro(Map<String, Object?> body) =>
      _post('roommates/intro', body);
  Future<ApiResponse> listServices({String? market}) => _get(
    market == null ? 'services' : 'services?market=${Uri.encodeComponent(market)}',
  );
  Future<ApiResponse> listServiceOrders() => _get('services/orders');
  Future<ApiResponse> createServiceOrder(Map<String, Object?> body) =>
      _post('services/orders', body);
  Future<ApiResponse> syncServiceOrderPayment(String ref) =>
      _post('services/orders/$ref/sync-payment', {});
  Future<ApiResponse> listSupportTickets() => _get('support/tickets');
  Future<ApiResponse> createSupportTicket(Map<String, Object?> body) =>
      _post('support/tickets', body);
  Future<ApiResponse> replySupportTicket(String id, String body) =>
      _post('support/tickets/$id/messages', {'body': body});
  Future<ApiResponse> exportPersonalData() => _get('auth/me/export');

  Future<ApiResponse> firebaseSignInWithPassword({
    required String webApiKey,
    required String email,
    required String password,
    required bool signUp,
  }) =>
      _firebaseIdentityRequest(
        endpoint: signUp ? 'accounts:signUp' : 'accounts:signInWithPassword',
        webApiKey: webApiKey,
        payload: {
          'email': email,
          'password': password,
          'returnSecureToken': true,
        },
      );

  Future<ApiResponse> firebaseUpdateProfile({
    required String webApiKey,
    required String idToken,
    required String displayName,
  }) =>
      _firebaseIdentityRequest(
        endpoint: 'accounts:update',
        webApiKey: webApiKey,
        payload: {
          'idToken': idToken,
          'displayName': displayName,
          'returnSecureToken': true,
        },
      );

  Future<ApiResponse> firebaseSendPasswordReset({
    required String webApiKey,
    required String email,
  }) =>
      _firebaseIdentityRequest(
        endpoint: 'accounts:sendOobCode',
        webApiKey: webApiKey,
        payload: {'requestType': 'PASSWORD_RESET', 'email': email},
      );

  Future<ApiResponse> firebaseRefreshToken({
    required String webApiKey,
    required String refreshToken,
  }) async {
    final uri = Uri.parse(
      'https://securetoken.googleapis.com/v1/token?key=$webApiKey',
    );
    try {
      final res = await _client
          .post(
            uri,
            headers: {'Content-Type': 'application/x-www-form-urlencoded'},
            body: 'grant_type=refresh_token&refresh_token=${Uri.encodeComponent(refreshToken)}',
          )
          .timeout(const Duration(seconds: 10));
      final decoded = jsonDecode(res.body);
      final map = decoded is Map<String, dynamic>
          ? decoded
          : <String, dynamic>{};
      return ApiResponse(
        statusCode: res.statusCode,
        body: map,
        code: (map['error'] as Map?)?['message'] as String?,
        message: (map['error'] as Map?)?['message'] as String?,
      );
    } catch (_) {
      return ApiResponse.unreachable();
    }
  }

  Future<ApiResponse> _firebaseIdentityRequest({
    required String endpoint,
    required String webApiKey,
    required Map<String, Object?> payload,
  }) async {
    final uri = Uri.parse(
      'https://identitytoolkit.googleapis.com/v1/$endpoint?key=$webApiKey',
    );
    try {
      final res = await _client
          .post(
            uri,
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(payload),
          )
          .timeout(const Duration(seconds: 10));
      final decoded = jsonDecode(res.body);
      final map = decoded is Map<String, dynamic>
          ? decoded
          : <String, dynamic>{};
      return ApiResponse(
        statusCode: res.statusCode,
        body: map,
        code: (map['error'] as Map?)?['message'] as String?,
        message: (map['error'] as Map?)?['message'] as String?,
      );
    } catch (_) {
      return ApiResponse.unreachable();
    }
  }

  void close() => _client.close();

  Future<ApiResponse> _get(String path) => _request('GET', path);
  Future<ApiResponse> _delete(String path) => _request('DELETE', path);
  Future<ApiResponse> _post(
    String path,
    Map<String, Object?> body, {
    Map<String, String>? extraHeaders,
  }) => _request('POST', path, body: body, extraHeaders: extraHeaders);
  Future<ApiResponse> _put(String path, Map<String, Object?> body) =>
      _request('PUT', path, body: body);
  Future<ApiResponse> _patch(String path, Map<String, Object?> body) =>
      _request('PATCH', path, body: body);

  Future<ApiResponse> _request(
    String method,
    String path, {
    Map<String, Object?>? body,
    Map<String, String>? extraHeaders,
    bool retriedAfterRefresh = false,
  }) async {
    final uri = _baseUri.resolve(path);
    final headers = <String, String>{
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      if (_authToken != null && _authToken!.isNotEmpty)
        'Authorization': 'Bearer $_authToken',
      ...?extraHeaders,
    };

    try {
      final http.Response response;
      switch (method) {
        case 'GET':
          response = await _client
              .get(uri, headers: headers)
              .timeout(const Duration(seconds: 26));
        case 'DELETE':
          response = await _client
              .delete(uri, headers: headers)
              .timeout(const Duration(seconds: 26));
        case 'PUT':
          response = await _client
              .put(uri, headers: headers, body: jsonEncode(body ?? {}))
              .timeout(const Duration(seconds: 26));
        case 'PATCH':
          response = await _client
              .patch(uri, headers: headers, body: jsonEncode(body ?? {}))
              .timeout(const Duration(seconds: 26));
        default:
          response = await _client
              .post(uri, headers: headers, body: jsonEncode(body ?? {}))
              .timeout(const Duration(seconds: 30));
      }

      if (response.statusCode == 401 &&
          !retriedAfterRefresh &&
          _authToken != null &&
          onTokenRefresh != null) {
        final refreshed = await onTokenRefresh!();
        if (refreshed != null && refreshed.isNotEmpty) {
          _authToken = refreshed;
          return await _request(
            method,
            path,
            body: body,
            extraHeaders: extraHeaders,
            retriedAfterRefresh: true,
          );
        }
      }
      final decoded = response.body.isEmpty
          ? <String, dynamic>{}
          : jsonDecode(response.body);
      final responseBody = decoded is Map<String, dynamic>
          ? decoded
          : <String, dynamic>{'data': decoded};
      return ApiResponse(
        statusCode: response.statusCode,
        body: responseBody,
        code: responseBody['code'] as String?,
        message: _message(responseBody['message']),
      );
    } on TimeoutException {
      return ApiResponse.unreachable();
    } on http.ClientException {
      return ApiResponse.unreachable();
    } on FormatException {
      return const ApiResponse(
        statusCode: 502,
        body: {},
        code: 'INVALID_SERVER_RESPONSE',
      );
    } catch (_) {
      return ApiResponse.unreachable();
    }
  }

  static String? _message(Object? value) {
    if (value is String) return value;
    if (value is List) return value.whereType<String>().join('\n');
    return null;
  }

  static Uri _configuredBaseUri() {
    const configured = String.fromEnvironment('API_BASE_URL');
    if (configured.isNotEmpty) return Uri.parse(configured);
    if (kIsWeb) {
      return Uri.parse('http://127.0.0.1:3000/api/v1/');
    }
    return Uri.parse('http://10.0.2.2:3000/api/v1/');
  }

  static Uri _normalizedBaseUri(Uri uri) {
    if (uri.scheme != 'https' && uri.scheme != 'http') {
      throw ArgumentError.value(uri, 'baseUri', 'Must use HTTP or HTTPS.');
    }
    if (uri.path.endsWith('/')) return uri;
    return uri.replace(path: '${uri.path}/');
  }
}
