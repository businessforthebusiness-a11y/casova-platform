# Backend project rules

## Current technical decisions

- NestJS 12, TypeScript strict mode, ECMAScript modules. Relative source imports use `.js` extensions.
- PostgreSQL is the durable record for quotes, bookings, payment attempts, supplier attempts, webhook receipts, audit events, and transactional outbox messages.
- Prisma ORM 7 with its PostgreSQL driver adapter; all schema changes go through reviewed Prisma migrations. Never enable automatic schema synchronization in a deployed environment.
- This is a modular monolith at the start. Split services only when measured load, team boundaries, or supplier isolation require it.
- Authentication is delegated to an OIDC issuer. Verify access-token signature, issuer, audience, and expiry from a configured JWKS endpoint. Never implement a development token bypass in a production path.

## Money and booking invariants

- Never trust a price, currency, total, commission, supplier reference, or payment status sent by Flutter. Load the server-side quote and recalculate the payable amount.
- Store amounts in integer minor units with ISO 4217 currency codes. Preserve the supplier amount, mandatory fees, user-selected extras, our permitted fee, and final total as separate quote fields.
- Keep payment state, supplier booking state, and ticket/document issuance state separate. A successful payment does not mean a supplier accepted the booking; a confirmed booking does not mean a ticket was issued.
- Every payment, booking creation, cancellation, refund, and webhook must have an idempotency key or an authenticated provider event identifier enforced by a database uniqueness constraint.
- Before retrying a supplier booking after timeout, query by the same immutable supplier reference. Never create a second booking just because the first response was lost.
- Commit state changes and corresponding outbox messages in one PostgreSQL transaction. Outbox consumers must tolerate duplicate delivery.
- Append audit and financial events. Never rewrite a settled record to hide a prior state.
- Do not store card numbers or CVV. Use a contracted PSP's tokenized/hosted payment flow.
- No sample price, fake supplier, mock payment, or demo ticket may appear in production configuration or be presented as live inventory.
- Booking and payment endpoints stay unavailable until OIDC, supplier, PSP, merchant role, support, and market requirements have passed the readiness gates in the project research.

## Security and operations

- Validate every request; reject unknown fields. Apply authentication and ownership checks before returning a booking or document.
- Keep supplier, PSP, identity, and database credentials in environment/secret storage. Never commit `.env`, log secrets, or return internal provider errors to clients.
- Use explicit timeouts. Retry only safe reads or operations whose provider contract guarantees idempotency. Use a circuit breaker for unstable suppliers.
- Readiness checks include PostgreSQL. Liveness checks must not depend on upstream providers.
- Configure CORS from an explicit allowlist. Use TLS at the edge, request-size limits, rate limits, redacted structured logs, backups, and alerting before production.
- Do not enable third-party telemetry without an approved data-processing and retention decision.

## Nest package review

Check the current official NestJS documentation before using framework features. First-party packages exist for idempotency, outbox, resilience, and webhooks. Their APIs and persistence guarantees must be checked against the pinned package release. Avoid relying on a pre-1.0 package as the sole safety control for real-money operations; database constraints and transaction logic remain authoritative.
