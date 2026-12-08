# Flutter mobile app

This is the Flutter mobile app for the student relocation platform. The public brand name is still undecided.

## Current scope

- English, French, and Italian interface strings.
- English, French, and Italian settings persist on the device.
- Country markets for Italy, France, and the United Kingdom persist and filter available destination cities; each market sets EUR or GBP by default.
- Flight and housing forms send validated searches to the backend. Flight city names map to airport codes and searches include the market and display currency. Successful multi-source replies render source status and separate cheapest, best-value, premium/top-rated, and highest-price views.
- Search errors come from the API and are localized in the app. No prices, listings, or payment action appear while supplier access is disabled.
- Account login, live supplier inventory, payment, and direct booking are not connected yet. The result UI only renders real offers returned by registered server-side adapters; it has no sample-price fallback.

## Run

```powershell
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1/
```

Start the backend PostgreSQL service and API first. `10.0.2.2` is the Android emulator host alias. For a physical device, pass the host machine's LAN address. Release builds require an HTTPS `API_BASE_URL`.

## Build a debug APK

```powershell
flutter build apk --debug
```

Output: `build/app/outputs/flutter-apk/app-debug.apk`.

The Android application ID `com.example.student_relocation_app` is temporary and must be replaced before any store release.

## Current verification

- `flutter test` passes 12 regular tests for market/city filtering, search entry-point taps, housing request fields, airport-code mapping, API routes, request payloads, and provider-disabled responses. One live-backend smoke test is opt-in.
- `flutter analyze` passes.
- The debug APK builds and is installed on the Android 15 `Absher_Play_API_35` emulator.
- The local API readiness check returns `200` with PostgreSQL up. Direct valid flight and housing requests return the expected `503` supplier-disabled response; a market/city mismatch returns `400`.
- The opt-in live smoke check passed against the running local NestJS API through the Flutter API client: readiness `200`, valid France flight/housing searches `503` with the provider codes, and Paris under Italy `400`.
- A search submitted from the installed Android flight screen reached the local NestJS API through `10.0.2.2`; the screen displayed the supplier-unavailable response instead of offers.
- To repeat that live check, start the backend and run `flutter test --dart-define=RUN_LOCAL_BACKEND_SMOKE=true test/backend_api_live_smoke_test.dart`.
- The Android emulator can reach the host bridge (`10.0.2.2`) and port `3000`; this is a network check, not proof of a completed Flutter-screen-to-provider booking.
- No real air fare, accommodation listing, booking, or payment is available yet. The backend currently has no registered provider adapter, so live results cannot populate the new comparison views yet.

See the [emulator UI review](../research/12_flutter_ui_review_ar.md) for screenshots and limits.
