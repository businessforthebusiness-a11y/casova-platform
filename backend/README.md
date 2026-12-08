# Relocation platform backend

NestJS API for the Flutter travel and relocation app. It establishes the secure booking core and a multi-provider search/ranking pipeline. It does not yet connect an approved travel supplier, identity issuer, payment processor, or live inventory.

## Stack

- NestJS 12 / TypeScript ESM
- PostgreSQL with explicit migrations
- Prisma ORM 7 and the PostgreSQL driver adapter
- OIDC/JWKS token verification for protected booking operations
- OpenAPI, request validation, rate limiting, health/readiness endpoints
- Supplier and payment ports kept behind server-side adapters

## Run locally

1. Copy `.env.example` to `.env` and keep the development password local only.
2. Start the isolated PostgreSQL database with `docker compose up -d postgres` (Docker Desktop must be running). It listens on `127.0.0.1:5433` to avoid colliding with another local database.
3. Install packages with `npm install`.
4. Generate the ORM client with `npm run prisma:generate`.
5. Apply checked-in migrations with `npm run db:migrate:deploy`.
6. Start the API with `npm run start:dev`.

OpenAPI is served at `/api/docs`; liveness and readiness are available at `/api/v1/health/live` and `/api/v1/health/ready`.

## Current API boundary

- Flight and lodging search validate their market and search fields, then query every registered supplier adapter concurrently. Successful responses return source status, offer freshness/expiry, comparable totals, and separate cheapest, best-value, premium/top-rated, and highest-price rankings. No adapters are registered in this build, so valid searches return `503` with a `*_SUPPLIERS_NOT_CONFIGURED` code.
- Booking creation is authenticated, quote-owned, terms-gated, and requires an idempotency key. It returns `503` while payment and supplier integrations are disabled.
- The idempotency, outbox, webhook receipt, audit, and balanced-ledger helpers are database foundations. The external booking worker and real provider adapters are not active.
- No passenger document, card, or CVV data is accepted or stored. Traveller data encryption and retention need a managed key service before direct booking can be enabled.
- All provider environment settings are deliberately restricted to `disabled` in this build. Provider adapters and production credentials must be added only after partner approval and their display/booking terms are reviewed.

## Multi-source comparison contract

- Each source implements the server-side flight or lodging port. Results are gathered concurrently with a bounded timeout; failures are reported per provider, and one failed source does not erase offers from healthy sources.
- Offers are compared only in the requested currency, by total mandatory price, and only while the supplier's offer expiry is in the future. The response tells the app when it was checked and whether the result is partial.
- Flight best-value ordering uses a documented score over total price, duration, stops, included baggage, and cancellation flexibility. Lodging uses total price, guest rating, and cancellation flexibility. These are transparent sorting heuristics, not a promise that an option is objectively best.
- `premium` means premium cabin for flights and rated accommodation ordered by guest rating. `highestPriced` is a separate ranking so expensive options remain visible.
- The adapters return no synthetic inventory. A provider must be contractually allowed to supply prices and support the intended booking flow before it can be registered.

## Readiness boundary

The API must fail closed for flight/housing search and booking while the corresponding supplier or payment adapter is disabled. It must never return synthetic prices, pretend a supplier confirmed a booking, or mark a ticket issued without the supplier's document reference. Set production secrets only after the identity, supplier, payment, legal, accounting, and customer-support gates are satisfied.

See the parent project's [booking and money-safety design](../research/06_direct_booking_backend_and_money_safety_ar.md) and [supplier landscape](../research/08_supplier_landscape_and_market_entry_ar.md).
See [backend core implementation status](../research/13_backend_core_implementation_ar.md) for the implemented schema, safeguards, validation results, and remaining commercial integrations.
