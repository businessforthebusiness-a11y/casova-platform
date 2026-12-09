import assert from 'node:assert/strict';
import test from 'node:test';
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Reflector } from '@nestjs/core';
import type { BackendEnvironment } from '../src/config/environment.js';
import {
  assertBookingTransition,
  assertPaymentTransition,
  assertSupplierTransition,
} from '../src/bookings/booking-state-machine.js';
import {
  buildBookingInvoicePayload,
  renderBookingInvoiceHtml,
} from '../src/bookings/invoice-renderer.js';
import {
  AIRPORT_DIRECTORY,
  GLOBAL_CITY_BY_SLUG,
  haversineKm,
} from '../src/catalog/market-catalog.js';
import { CatalogService } from '../src/catalog/catalog.service.js';
import { GeoLocateService } from '../src/catalog/geo-locate.service.js';
import { matchBestGeoPhoto } from '../src/catalog/wikimedia-photos.js';
import { CacheCoalescer } from '../src/common/cache-coalescer.js';
import { RateLimitGuard } from '../src/common/guards/rate-limit.guard.js';
import { assertJournalTransfer } from '../src/financial/journal-invariants.js';
import { FlightMetaDirectorySupplier } from '../src/integrations/flights/flight-meta-directory.supplier.js';
import { parseCrousPricingFromInfos, parseHouseServices } from '../src/integrations/lodging/crous-france-lodging.supplier.js';
import { decimalToMinorUnits, parseIsoDurationMinutes } from '../src/integrations/money-utils.js';
import { rankOffers } from '../src/integrations/provider-search.js';
import {
  buildDirectoryRankings,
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

void test('FlightMetaDirectorySupplier computes global multi-hub intelligence across all 5 tiers', async () => {
  const supplier = new FlightMetaDirectorySupplier();
  const controller = new AbortController();

  const cairoToRome = await supplier.search(
    {
      market: 'WW',
      origin: 'CAI',
      destination: 'FCO',
      departureDate: '2027-06-15',
      travellers: 1,
      currency: 'EGP',
    },
    controller.signal,
  );
  assert.ok(cairoToRome.length >= 12);
  const budgetPair = cairoToRome.find((o) => o.supplierOfferId.endsWith('budget-hub-pair'));
  assert.ok(budgetPair, 'Should include SPX->CIA budget airport hack for CAI->FCO');
  assert.equal(budgetPair.segments[0]?.origin, 'SPX');
  assert.equal(budgetPair.segments[0]?.destination, 'CIA');
  assert.ok((budgetPair.displaySnapshot.distanceKm as number) > 1900);

  const dirRankings = buildDirectoryRankings(cairoToRome);
  assert.ok(dirRankings.cheapest.length >= 2);
  assert.ok(dirRankings.bestValue.length >= 2);
  assert.ok(dirRankings.goodDeals.length >= 2);
  assert.ok(dirRankings.premium.length >= 2);
  assert.ok(dirRankings.highestPriced.length >= 2);

  const parisToLondon = await supplier.search(
    {
      market: 'WW',
      origin: 'CDG',
      destination: 'LHR',
      departureDate: '2027-07-10',
      travellers: 2,
      currency: 'EUR',
    },
    controller.signal,
  );
  assert.ok(
    parisToLondon.some((o) => o.supplierOfferId.endsWith('omio-air-rail')),
    'Intra-EU short routes should include Omio air+rail compare',
  );
});

void test('Global catalog covers MENA/global hubs and resolves places locally', async () => {
  assert.ok(GLOBAL_CITY_BY_SLUG.cairo);
  assert.ok(GLOBAL_CITY_BY_SLUG.dubai);
  assert.ok(GLOBAL_CITY_BY_SLUG.tokyo);
  assert.ok(AIRPORT_DIRECTORY.CAI.nearbyAirports.includes('SPX'));
  assert.ok(haversineKm(30.0444, 31.2357, 25.2048, 55.2708) > 2300);

  const catalog = new CatalogService();
  const cairoMatches = await catalog.searchPlaces('cairo');
  assert.ok(cairoMatches.some((p) => p.slug === 'cairo' && p.primaryAirport === 'CAI'));
});

void test('RateLimitGuard throttles abusive bursts while allowing skipped health checks', () => {
  let skipFlag = false;
  const reflector = {
    getAllAndOverride: () => skipFlag,
  } as unknown as Reflector;
  const config = {
    get: (key: string) => (key === 'THROTTLE_TTL_MS' ? 60_000 : 2),
  } as unknown as ConfigService<BackendEnvironment, true>;

  const guard = new RateLimitGuard(reflector, config);
  const ctx = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }, ip: '127.0.0.1' }),
    }),
  } as unknown as ExecutionContext;

  assert.equal(guard.canActivate(ctx), true);
  assert.equal(guard.canActivate(ctx), true);
  assert.throws(() => guard.canActivate(ctx), /Too many requests/);

  skipFlag = true;
  assert.equal(guard.canActivate(ctx), true);
});

void test('GeoLocateService resolves edge Geo-IP headers and matchBestGeoPhoto prioritizes nearby images', async () => {
  const geo = new GeoLocateService();
  const riyadh = await geo.locateUser({
    headers: {
      'x-casova-geo-country': 'SA',
      'x-casova-geo-city': 'Riyadh',
      'x-casova-geo-lat': '24.7136',
      'x-casova-geo-lon': '46.6753',
    },
  });
  assert.equal(riyadh.detected, true);
  assert.equal(riyadh.source, 'edge_geo');
  assert.equal(riyadh.countryCode, 'SA');
  assert.equal(riyadh.currency, 'SAR');
  assert.equal(riyadh.primaryAirport, 'RUH');

  const fallback = await geo.locateUser({ headers: {} });
  assert.equal(fallback.detected, false);
  assert.equal(fallback.primaryAirport, 'CAI');

  const matched = matchBestGeoPhoto(
    [
      { title: 'Citadel of Cairo', url: 'https://upload.wikimedia.org/citadel.jpg', lat: 30.029, lon: 31.26 },
      { title: 'Four Seasons Hotel Cairo', url: 'https://upload.wikimedia.org/fs.jpg', lat: 30.036, lon: 31.229 },
    ],
    'Four Seasons Hotel',
    30.036,
    31.229,
    0,
  );
  assert.equal(matched, 'https://upload.wikimedia.org/fs.jpg');
});
