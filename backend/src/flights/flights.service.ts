import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CatalogService } from '../catalog/catalog.service.js';
import { GLOBAL_AIRPORT_BY_IATA } from '../catalog/global-airports.js';
import {
  haversineKm,
  SUPPORTED_CITIES,
} from '../catalog/market-catalog.js';
import { CacheCoalescer } from '../common/cache-coalescer.js';
import type { BackendEnvironment } from '../config/environment.js';
import { FlightSearchDto } from './flight-search.dto.js';
import {
  FLIGHT_SUPPLIERS,
  type FlightSearchCommand,
  type FlightSupplierPort,
  type NormalizedFlightOffer,
} from '../integrations/flight-supplier.port.js';
import {
  bestValueScores,
  rankOffers,
  searchAcrossProviders,
  SupplierSearchUnavailableError,
  type RankedOffer,
} from '../integrations/provider-search.js';
import {
  buildDirectoryRankings,
  calculateAllInTotalMinor,
  computeMarketDealMetrics,
  type DealMetric,
  type PlatformFeeRule,
} from '../pricing/price-calculator.js';

@Injectable()
export class FlightsService {
  private readonly coalescer = new CacheCoalescer<Record<string, unknown>>(180);

  constructor(
    @Inject(FLIGHT_SUPPLIERS)
    private readonly suppliers: readonly FlightSupplierPort[],
    private readonly catalog: CatalogService,
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  private feeRule(): PlatformFeeRule {
    const maxRaw = this.config.get('PLATFORM_MAX_FEE_MINOR', { infer: true });
    return {
      feeBps: BigInt(this.config.get('PLATFORM_FEE_BPS', { infer: true })),
      minFeeMinor: BigInt(
        this.config.get('PLATFORM_MIN_FEE_MINOR', { infer: true }),
      ),
      maxFeeMinor: maxRaw !== undefined ? BigInt(maxRaw) : undefined,
    };
  }

  async search(query: FlightSearchDto) {
    if (query.origin === query.destination) {
      throw new BadRequestException({
        code: 'INVALID_ROUTE',
        message: 'Departure and arrival airports must be different.',
      });
    }

    if (query.tripType === 'ONE_WAY' && query.returnDate) {
      throw new BadRequestException({
        code: 'RETURN_DATE_NOT_ALLOWED',
        message: 'A return date cannot be sent for a one-way trip.',
      });
    }

    if (query.tripType === 'ROUND_TRIP') {
      if (!query.returnDate) {
        throw new BadRequestException({
          code: 'RETURN_DATE_REQUIRED',
          message: 'A return date is required for a round trip.',
        });
      }
      if (query.returnDate <= query.departureDate) {
        throw new BadRequestException({
          code: 'INVALID_RETURN_DATE',
          message: 'The return date must be after the departure date.',
        });
      }
    }

    const command: FlightSearchCommand = {
      market: query.market,
      origin: query.origin,
      destination: query.destination,
      departureDate: query.departureDate,
      ...(query.returnDate ? { returnDate: query.returnDate } : {}),
      travellers: query.travellers,
      currency: query.currency,
      ...(query.cabinClass ? { cabinClass: query.cabinClass } : {}),
      ...(query.flexibleDays !== undefined
        ? { flexibleDays: query.flexibleDays }
        : {}),
      ...(query.maxStops !== undefined ? { maxStops: query.maxStops } : {}),
      ...(query.baggageRequired !== undefined
        ? { baggageRequired: query.baggageRequired }
        : {}),
    };

    try {
      const cacheKey = CacheCoalescer.keyFromObject('flights', query);
      return await this.coalescer.getOrCompute(
        cacheKey,
        (res) =>
          Array.isArray(res['offers']) && (res['offers'] as unknown[]).length > 0
            ? 90_000
            : 300_000,
        async () => {
          const batch = await searchAcrossProviders({
        providers: this.suppliers,
        command,
        currency: query.currency,
        getCurrency: (offer) => offer.price.currency,
        getIdentity: (offer) => `${offer.supplier}:${offer.supplierOfferId}`,
        isCurrentlyValid: isFlightOfferValid,
        isPriced: (offer) =>
          (offer.price.amountMinor + offer.mandatoryFees.amountMinor) > 0n &&
          offer.bookingMode !== 'EXTERNAL_REFERRAL',
        normalizeCurrency: async (offer, targetCurrency) => {
          if (offer.bookingMode === 'EXTERNAL_REFERRAL') {
            return {
              ...offer,
              price: { amountMinor: 0n, currency: targetCurrency },
              mandatoryFees: { amountMinor: 0n, currency: targetCurrency },
            };
          }
          const total = offer.price.amountMinor + offer.mandatoryFees.amountMinor;
          const convertedBase = await this.catalog.convertMinor(
            offer.price.amountMinor,
            offer.price.currency,
            targetCurrency,
          );
          const convertedFees = await this.catalog.convertMinor(
            offer.mandatoryFees.amountMinor,
            offer.mandatoryFees.currency,
            targetCurrency,
          );
          if (!convertedBase || !convertedFees) return null;
          return {
            ...offer,
            originalCurrency: offer.price.currency,
            originalTotalMinor: total,
            fxRateApplied: convertedBase.fxRateApplied,
            price: {
              amountMinor: convertedBase.amountMinor,
              currency: targetCurrency,
            },
            mandatoryFees: {
              amountMinor: convertedFees.amountMinor,
              currency: targetCurrency,
            },
          };
        },
      });

      const rule = this.feeRule();
      const filteredOffers = batch.offers
        .filter((offer) => {
          if (
            query.maxStops !== undefined &&
            offer.stops !== undefined &&
            offer.stops > query.maxStops
          ) {
            return false;
          }
          if (query.baggageRequired && offer.baggageIncluded !== true) {
            return false;
          }
          return true;
        })
        .map((offer) => {
          if ((offer.bookingMode ?? 'DIRECT_IN_APP') !== 'DIRECT_IN_APP') {
            return offer;
          }
          const allIn = calculateAllInTotalMinor(
            offer.price.amountMinor,
            offer.mandatoryFees.amountMinor,
            0n,
            rule,
          );
          return {
            ...offer,
            price: {
              amountMinor: allIn.presentedBaseMinor,
              currency: offer.price.currency,
            },
          };
        });

      const ranked = filteredOffers.map(toRankedOffer);
      const rankings = rankOffers(ranked);
      const scores = bestValueScores(ranked);
      const dealMetrics = computeMarketDealMetrics(ranked);
      const directoryRankings = buildDirectoryRankings(batch.directoryOffers);
      const routeIntelligence = buildRouteIntelligence(
        query.origin,
        query.destination,
      );

      return {
        searchedAt: batch.searchedAt,
        currency: query.currency,
        partial: batch.partial,
        nearbyAirports: routeIntelligence.destinationAirports,
        routeIntelligence,
        comparison: {
          method: 'all_in_fare_ecb_fx_normalized',
          bestValueWeights: rankings.bestValueWeights,
        },
        rankings: {
          cheapest: rankings.cheapest,
          bestValue: rankings.bestValue,
          goodDeals: rankings.goodDeals,
          premium: rankings.premium,
          highestPriced: rankings.highestPriced,
        },
        directoryRankings,
        providers: batch.providers,
        offers: filteredOffers.map((offer) =>
          toFlightOfferResponse(
            offer,
            scores.get(offerId(offer)) ?? 0,
            dealMetrics.get(offerId(offer)),
          ),
        ),
        directoryOffers: batch.directoryOffers.map((offer) =>
          toFlightOfferResponse(offer, 0),
        ),
      };
        },
      );
    } catch (error) {
      if (error instanceof SupplierSearchUnavailableError) {
        const notConfigured = error.code === 'SUPPLIERS_NOT_CONFIGURED';
        throw new ServiceUnavailableException({
          code: notConfigured
            ? 'FLIGHT_SUPPLIERS_NOT_CONFIGURED'
            : 'FLIGHT_SUPPLIERS_UNAVAILABLE',
          message: notConfigured
            ? 'Live flight API keys (Duffel, Amadeus, Kiwi Tequila, Travelpayouts, or SerpApi) are not configured on this server yet.'
            : 'Every configured flight source failed for this search.',
          providers: error.providers,
          nearbyAirports: nearbyAirportsFor(query.destination),
        });
      }
      throw error;
    }
  }
}

function nearbyAirportsFor(iata: string): readonly string[] {
  const upper = iata.trim().toUpperCase();
  const dir = GLOBAL_AIRPORT_BY_IATA[upper];
  if (dir) return dir.nearbyAirports;
  const city = SUPPORTED_CITIES.find(
    (c) => c.primaryAirport === upper || c.nearbyAirports.includes(upper),
  );
  return city ? city.nearbyAirports : [upper];
}

function buildRouteIntelligence(origin: string, destination: string) {
  const orig = GLOBAL_AIRPORT_BY_IATA[origin.trim().toUpperCase()];
  const dest = GLOBAL_AIRPORT_BY_IATA[destination.trim().toUpperCase()];
  const distanceKm =
    orig && dest ? Math.round(haversineKm(orig.lat, orig.lon, dest.lat, dest.lon)) : null;
  const estimatedDirectMinutes =
    distanceKm !== null ? Math.max(55, Math.round((distanceKm / 780) * 60 + 35)) : null;
  const co2EstimateKg =
    distanceKm !== null ? Math.max(28, Math.round(distanceKm * 0.115)) : null;

  const originAirports = orig?.nearbyAirports ?? nearbyAirportsFor(origin);
  const destinationAirports = dest?.nearbyAirports ?? nearbyAirportsFor(destination);
  const budgetAirports = [
    ...new Set(
      [...originAirports, ...destinationAirports].filter(
        (code) => GLOBAL_AIRPORT_BY_IATA[code]?.budgetHub === true,
      ),
    ),
  ];
  const recommendedCarriers = [
    ...new Set([...(orig?.flagCarriers ?? []), ...(dest?.flagCarriers ?? [])]),
  ].slice(0, 6);

  const hasBudgetHubHack = budgetAirports.length > 0;
  const tipParts: string[] = [];
  if (hasBudgetHubHack) {
    tipParts.push(
      `Check low-cost secondary airports (${budgetAirports.join(', ')}) for 20-55% lower fares.`,
    );
  }
  if (distanceKm !== null && distanceKm <= 1400) {
    tipParts.push(
      `Short corridor (~${distanceKm} km): also compare city-center rail options alongside budget flights.`,
    );
  }
  if (tipParts.length === 0) {
    tipParts.push(
      'Compare Kiwi virtual interlining, Skyscanner whole-month calendar, and official carrier direct cabin baggage rules.',
    );
  }

  return {
    origin: origin.trim().toUpperCase(),
    destination: destination.trim().toUpperCase(),
    originCity: orig?.cityName ?? null,
    destinationCity: dest?.cityName ?? null,
    distanceKm,
    estimatedDirectMinutes,
    co2EstimateKg,
    originAirports,
    destinationAirports,
    budgetAirports,
    hasBudgetHubHack,
    recommendedCarriers,
    tip: tipParts.join(' '),
  };
}

function offerId(offer: NormalizedFlightOffer): string {
  return `${offer.supplier}:${offer.supplierOfferId}`;
}

function isFlightOfferValid(offer: NormalizedFlightOffer, now: Date): boolean {
  if (!/^[A-Z]{3}$/.test(offer.price.currency)) return false;
  if (offer.mandatoryFees.currency !== offer.price.currency) return false;
  if (offer.price.amountMinor < 0n || offer.mandatoryFees.amountMinor < 0n) {
    return false;
  }
  const expiresAt = Date.parse(offer.expiresAt);
  return Number.isFinite(expiresAt) && expiresAt > now.getTime();
}

function toRankedOffer(offer: NormalizedFlightOffer): RankedOffer {
  return {
    id: offerId(offer),
    totalMinor: offer.price.amountMinor + offer.mandatoryFees.amountMinor,
    cabinClass: offer.cabinClass,
    durationMinutes: offer.durationMinutes,
    stops: offer.stops,
    baggageIncluded: offer.baggageIncluded,
    cancellable: offer.cancellable,
  };
}

function toFlightOfferResponse(
  offer: NormalizedFlightOffer,
  valueScore: number,
  dealMetric?: DealMetric,
) {
  const totalMinor = offer.price.amountMinor + offer.mandatoryFees.amountMinor;
  const pricingAvailable =
    (offer.displaySnapshot?.pricingAvailable as boolean | undefined) ??
    totalMinor > 0n;
  return {
    id: offerId(offer),
    supplier: offer.supplier,
    supplierOfferId: offer.supplierOfferId,
    sourceKind: offer.sourceKind ?? 'LIVE_API',
    bookingMode: offer.bookingMode ?? 'DIRECT_IN_APP',
    pricingAvailable,
    externalUrl: offer.externalUrl ?? null,
    checkedAt: offer.checkedAt,
    expiresAt: offer.expiresAt,
    currency: offer.price.currency,
    baseAmountMinor: offer.price.amountMinor.toString(),
    mandatoryFeesMinor: offer.mandatoryFees.amountMinor.toString(),
    totalAmountMinor: totalMinor.toString(),
    originalCurrency: offer.originalCurrency ?? null,
    originalTotalMinor: offer.originalTotalMinor?.toString() ?? null,
    fxRateApplied: offer.fxRateApplied ?? null,
    cabinClass: offer.cabinClass ?? null,
    segments: offer.segments,
    durationMinutes: offer.durationMinutes ?? null,
    stops: offer.stops ?? null,
    baggageIncluded: offer.baggageIncluded ?? null,
    baggageSummary: offer.baggageSummary,
    cancellable: offer.cancellable ?? null,
    valueScore,
    dealLabel: dealMetric?.dealLabel ?? null,
    savingsPercentVsMedian: dealMetric?.savingsPercentVsMedian ?? null,
    terms: offer.termsSnapshot,
    display: offer.displaySnapshot,
  };
}
