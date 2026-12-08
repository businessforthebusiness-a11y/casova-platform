import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:student_relocation_app/core/network/backend_api_client.dart';

const _runLiveBackendSmoke = bool.fromEnvironment('RUN_LOCAL_BACKEND_SMOKE');

void main() {
  test(
    'Flutter API client interoperates with the local NestJS API',
    () async {
      final api = BackendApiClient(
        baseUri: Uri.parse('http://127.0.0.1:3000/api/v1/'),
      );

      try {
        final readiness = await api.readiness();
        expect(readiness.statusCode, HttpStatus.ok);
        expect(readiness.body['status'], 'ok');

        final flight = await api.searchFlights({
          'market': 'FR',
          'origin': 'LHR',
          'destination': 'CDG',
          'departureDate': '2027-01-10',
          'tripType': 'ONE_WAY',
          'travellers': 1,
          'currency': 'EUR',
        });
        expect(flight.statusCode, HttpStatus.serviceUnavailable);
        expect(flight.code, 'FLIGHT_SUPPLIER_NOT_CONFIGURED');

        final housing = await api.searchHousing({
          'market': 'FR',
          'city': 'paris',
          'stayType': 'STUDENT_HOUSING',
          'checkIn': '2027-01-10',
          'checkOut': '2027-01-15',
          'guests': 1,
          'currency': 'EUR',
        });
        expect(housing.statusCode, HttpStatus.serviceUnavailable);
        expect(housing.code, 'LODGING_SUPPLIER_NOT_CONFIGURED');

        final wrongMarket = await api.searchHousing({
          'market': 'IT',
          'city': 'paris',
          'stayType': 'STUDENT_HOUSING',
          'checkIn': '2027-01-10',
          'checkOut': '2027-01-15',
          'guests': 1,
          'currency': 'EUR',
        });
        expect(wrongMarket.statusCode, HttpStatus.badRequest);
        expect(wrongMarket.code, 'CITY_OUTSIDE_MARKET');
      } finally {
        api.close();
      }
    },
    skip: _runLiveBackendSmoke ? false : 'Run with --dart-define=RUN_LOCAL_BACKEND_SMOKE=true and start backend.',
  );
}
