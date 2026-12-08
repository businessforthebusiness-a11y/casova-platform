import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertBookingTransition,
  assertPaymentTransition,
  assertSupplierTransition,
} from '../src/bookings/booking-state-machine.js';
import {
  buildBookingInvoicePayload,
  renderBookingInvoiceHtml,
} from '../src/bookings/invoice-renderer.js';
import { CacheCoalescer } from '../src/common/cache-coalescer.js';
import { assertJournalTransfer } from '../src/financial/journal-invariants.js';
import { parseCrousPricingFromInfos, parseHouseServices } from '../src/integrations/lodging/crous-france-lodging.supplier.js';
import { decimalToMinorUnits, parseIsoDurationMinutes } from '../src/integrations/money-utils.js';
import { rankOffers } from '../src/integrations/provider-search.js';
import {
  calculateAllInTotalMinor,
  calculatePlatformFeeMinor,
  computeMarketDealMetrics,
} from '../src/pricing/price-calculator.js';
import { assertQuoteMoney } from '../src/pricing/quote-invariants.js';

void test('rankOffers separates cheapest, bestValue, goodDeals, premium, and highestPriced', () => {
  const ranked = rankOffers(
    [
      {
        id: 'duffel:budget',
        totalMinor: 4900n,
        cabinClass: 'ECONOMY',
        durationMinutes: 310,
        stops: 2,
        baggageIncluded: false,
        cancellable: false,
      },
      {
        id: 'kiwi:sweet_spot',
        totalMinor: 8900n,
        cabinClass: 'ECONOMY',
        durationMinutes: 130,
        stops: 0,
        baggageIncluded: true,
        cancellable: true,
      },
      {
        id: 'duffel:comfort',
        totalMinor: 14500n,
        cabinClass: 'PREMIUM_ECONOMY',
        durationMinutes: 125,
        stops: 0,
        baggageIncluded: true,
        cancellable: true,
      },
      {
        id: 'duffel:business',
        totalMinor: 42000n,
        cabinClass: 'BUSINESS',
        durationMinutes: 120,
        stops: 0,
        baggageIncluded: true,
        cancellable: true,
      },
    ],
    'flight',
  );

  assert.equal(ranked.cheapest[0], 'duffel:budget');
  assert.equal(ranked.highestPriced[0], 'duffel:business');
  assert.ok(ranked.premium.includes('duffel:comfort'));
  assert.ok(ranked.premium.includes('duffel:business'));
  assert.ok(!ranked.premium.includes('duffel:budget'));
  assert.ok(ranked.goodDeals.includes('kiwi:sweet_spot'));
});

void test('parseCrousPricingFromInfos extracts real French student rents and deposit', () => {
  const sample = `
    T1 18m² - 379,22€
    T1 21m² - 414,86€
    Dépôt de garantie : 250,00 €
    Les charges (internet, électricité et eau) sont comprises dans le loyer
  `;
  const parsed = parseCrousPricingFromInfos(sample);
  assert.equal(parsed.rooms.length, 2);
  assert.equal(parsed.rooms[0].monthlyRentMinor, 37922n);
  assert.equal(parsed.rooms[1].monthlyRentMinor, 41486n);
  assert.equal(parsed.depositMinor, 25000n);
  assert.equal(parsed.billsIncluded, true);

  const services = parseHouseServices('{"house_service": ["Internet / Wifi", "Laverie"]}');
  assert.deepEqual(services, ['Internet / Wifi', 'Laverie']);
});

void test('decimalToMinorUnits and parseIsoDurationMinutes parse exact values', () => {
  assert.equal(decimalToMinorUnits('129.95'), 12995n);
  assert.equal(decimalToMinorUnits('49,50'), 4950n);
  assert.equal(parseIsoDurationMinutes('PT2H35M'), 155);
});

void test('quote, journal, and booking state invariants enforce safety', () => {
  assert.doesNotThrow(() =>
    assertQuoteMoney({
      supplierBaseMinor: 10_000n,
      mandatoryFeesMinor: 1_500n,
      selectedExtrasMinor: 500n,
      platformFeeMinor: 199n,
      totalMinor: 12_199n,
      currency: 'EUR',
    }),
  );

  assert.throws(() =>
    assertQuoteMoney({
      supplierBaseMinor: 10_000n,
      mandatoryFeesMinor: 0n,
      selectedExtrasMinor: 0n,
      platformFeeMinor: 0n,
      totalMinor: 9_999n,
      currency: 'EUR',
    }),
  );

  assert.throws(() =>
    assertJournalTransfer({
      debitAccountCode: 'same.acc',
      creditAccountCode: 'same.acc',
      amountMinor: 100n,
      currency: 'EUR',
    }),
  );

  assert.doesNotThrow(() => assertBookingTransition('CREATED', 'PAYMENT_AUTHORIZED'));
  assert.throws(() => assertBookingTransition('CANCELLED', 'CONFIRMED'));
  assert.doesNotThrow(() => assertPaymentTransition('AUTHORIZED', 'CAPTURED'));
  assert.doesNotThrow(() => assertSupplierTransition('NOT_SUBMITTED', 'SUBMITTING'));
});

void test('calculateAllInTotalMinor folds modest commission seamlessly into presented fare total', () => {
  const rule = { feeBps: 150n, minFeeMinor: 199n, maxFeeMinor: 2500n };
  const smallFee = calculatePlatformFeeMinor(5_000n, rule);
  assert.equal(smallFee, 199n); // respects floor 199 minor units

  const normal = calculateAllInTotalMinor(20_000n, 2_000n, 0n, rule);
  assert.equal(normal.platformFeeMinor, 330n); // 1.5% of 22000 = 330
  assert.equal(normal.presentedBaseMinor, 20_330n);
  assert.equal(normal.totalMinor, 22_330n);

  const capped = calculatePlatformFeeMinor(500_000n, rule);
  assert.equal(capped, 2_500n); // respects maxFeeMinor cap

  const deals = computeMarketDealMetrics([
    { id: 'a', totalMinor: 8_000n },
    { id: 'b', totalMinor: 12_000n },
    { id: 'c', totalMinor: 20_000n },
  ]);
  assert.equal(deals.get('a')?.dealLabel, 'BEST_BARGAIN');
  assert.equal(deals.get('a')?.savingsPercentVsMedian, 33);
});

void test('CacheCoalescer deduplicates concurrent calls to protect supplier quotas', async () => {
  const coalescer = new CacheCoalescer<{ count: number }>(50);
  let invocations = 0;
  const key = CacheCoalescer.keyFromObject('flight', { b: 2, a: 1 });
  const keyReordered = CacheCoalescer.keyFromObject('flight', { a: 1, b: 2 });
  assert.equal(key, keyReordered);

  const results = await Promise.all(
    Array.from({ length: 8 }, () =>
      coalescer.getOrCompute(key, 10_000, async () => {
        invocations++;
        await new Promise((r) => setTimeout(r, 15));
        return { count: invocations };
      }),
    ),
  );
  assert.equal(invocations, 1);
  assert.ok(results.every((r) => r.count === 1));
});

void test('buildBookingInvoicePayload generates clean customer receipt without exposing commission', () => {
  const now = new Date('2026-12-08T10:00:00Z');
  const invoice = buildBookingInvoicePayload({
    publicReference: 'CSV-ABC123',
    productType: 'FLIGHT',
    supplier: 'duffel_flights',
    supplierReference: 'PNR99Z',
    bookingStatus: 'CONFIRMED',
    paymentStatus: 'CAPTURED',
    currency: 'EUR',
    totalMinor: 18599n,
    createdAt: now,
    updatedAt: now,
    customerEmail: 'student@example.com',
    customerName: 'Marco Rossi',
    travellers: [{ givenName: 'Marco', familyName: 'Rossi' }],
    itinerary: {},
    paymentAttempt: {
      provider: 'stripe',
      providerPaymentId: 'pi_3abc',
      capturedAt: now,
      authorizedAt: now,
    },
  });
  assert.equal(invoice.invoiceNumber, 'INV-CSV-ABC123');
  assert.equal(invoice.status, 'PAID');
  assert.equal(invoice.formattedTotal, 'EUR 185.99');
  const html = renderBookingInvoiceHtml(invoice);
  assert.ok(html.includes('INV-CSV-ABC123'));
  assert.ok(!html.toLowerCase().includes('commission'));
  assert.ok(!JSON.stringify(invoice).includes('platformFeeMinor'));
});
