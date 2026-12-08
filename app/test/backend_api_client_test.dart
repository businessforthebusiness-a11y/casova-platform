import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:student_relocation_app/core/network/backend_api_client.dart';

void main() {
  group('BackendApiClient', () {
    late HttpServer server;
    late BackendApiClient api;
    final requests =
        <({String method, String path, Map<String, dynamic>? body})>[];

    setUp(() async {
      requests.clear();
      server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      server.listen((request) async {
        final bodyText = await utf8.decoder.bind(request).join();
        final body = bodyText.isEmpty
            ? null
            : jsonDecode(bodyText) as Map<String, dynamic>;
        requests.add((
          method: request.method,
          path: request.uri.path,
          body: body,
        ));

        if (request.uri.path.endsWith('/health/ready')) {
          request.response.statusCode = HttpStatus.ok;
          request.response.write(jsonEncode({'status': 'ok'}));
        } else if (request.uri.path.endsWith('/flights/search')) {
          request.response.statusCode = HttpStatus.serviceUnavailable;
          request.response.write(
            jsonEncode({
              'code': 'FLIGHT_SUPPLIER_NOT_CONFIGURED',
              'message': 'Live flight search is not available yet.',
            }),
          );
        } else if (request.uri.path.endsWith('/housing/search')) {
          request.response.statusCode = HttpStatus.serviceUnavailable;
          request.response.write(
            jsonEncode({
              'code': 'LODGING_SUPPLIER_NOT_CONFIGURED',
              'message': 'Live accommodation search is not available yet.',
            }),
          );
        } else {
          request.response.statusCode = HttpStatus.notFound;
          request.response.write(jsonEncode({'code': 'NOT_FOUND'}));
        }
        await request.response.close();
      });

      api = BackendApiClient(
        baseUri: Uri.parse('http://127.0.0.1:${server.port}/api/v1'),
      );
    });

    tearDown(() async {
      api.close();
      await server.close(force: true);
    });

    test('normalizes the API base path and reads readiness', () async {
      final response = await api.readiness();

      expect(response.statusCode, HttpStatus.ok);
      expect(response.isSuccess, isTrue);
      expect(requests.single.method, 'GET');
      expect(requests.single.path, '/api/v1/health/ready');
    });

    test(
      'sends the French market flight request and exposes provider status',
      () async {
        final requestBody = {
          'market': 'FR',
          'origin': 'LHR',
          'destination': 'CDG',
          'departureDate': '2027-01-10',
          'tripType': 'ONE_WAY',
          'travellers': 1,
          'currency': 'EUR',
        };

        final response = await api.searchFlights(requestBody);

        expect(response.statusCode, HttpStatus.serviceUnavailable);
        expect(response.code, 'FLIGHT_SUPPLIER_NOT_CONFIGURED');
        expect(requests.single.method, 'POST');
        expect(requests.single.path, '/api/v1/flights/search');
        expect(requests.single.body, requestBody);
      },
    );

    test(
      'sends the French market lodging request and exposes provider status',
      () async {
        final requestBody = {
          'market': 'FR',
          'city': 'paris',
          'stayType': 'STUDENT_HOUSING',
          'checkIn': '2027-01-10',
          'checkOut': '2027-01-15',
          'guests': 1,
          'currency': 'EUR',
        };

        final response = await api.searchHousing(requestBody);

        expect(response.statusCode, HttpStatus.serviceUnavailable);
        expect(response.code, 'LODGING_SUPPLIER_NOT_CONFIGURED');
        expect(requests.single.method, 'POST');
        expect(requests.single.path, '/api/v1/housing/search');
        expect(requests.single.body, requestBody);
      },
    );
  });
}
