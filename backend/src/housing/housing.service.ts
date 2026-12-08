import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CatalogService } from '../catalog/catalog.service.js';
import { GLOBAL_CITY_BY_SLUG } from '../catalog/market-catalog.js';
import { CacheCoalescer } from '../common/cache-coalescer.js';
import type { BackendEnvironment } from '../config/environment.js';
import {
  LODGING_SUPPLIERS,
  type LodgingSearchCommand,
  type LodgingSupplierPort,
  type NormalizedStayOffer,
} from '../integrations/lodging-supplier.port.js';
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
import { HousingSearchDto } from './housing-search.dto.js';

@Injectable()
export class HousingService {
  private readonly coalescer = new CacheCoalescer<Record<string, unknown>>(180);

  constructor(
    @Inject(LODGING_SUPPLIERS)
    private readonly suppliers: readonly LodgingSupplierPort[],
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

  async search(query: HousingSearchDto) {
    if (query.checkOut <= query.checkIn) {
      throw new BadRequestException({
        code: 'INVALID_STAY_DATES',
        message: 'Check-out must be after check-in.',
      });
    }

    const resolvedCity = await this.catalog.resolveCityLocation(
      query.city,
      query.market,
    );
    if (!resolvedCity) {
      throw new BadRequestException({
        code: 'CITY_NOT_FOUND',
        message:
          'Could not locate that city worldwide. Enter a valid city name or destination.',
      });
    }
    const cityCatalogMeta = GLOBAL_CITY_BY_SLUG[resolvedCity.slug];
    const effectiveMarket =
      query.market === 'WW' ? resolvedCity.countryCode : query.market;
    const effectiveCity = cityCatalogMeta ? resolvedCity.slug : resolvedCity.name;

    const command: LodgingSearchCommand = {
      market: effectiveMarket,
      city: effectiveCity,
      stayType: query.stayType,
      checkIn: query.checkIn,
      checkOut: query.checkOut,
      guests: query.guests,
      currency: query.currency,
      ...(query.maxBudgetMinor !== undefined
        ? { maxBudgetMinor: BigInt(query.maxBudgetMinor) }
        : {}),
      ...(query.billsIncludedOnly !== undefined
        ? { billsIncludedOnly: query.billsIncludedOnly }
        : {}),
      ...(query.cancellableOnly !== undefined
        ? { cancellableOnly: query.cancellableOnly }
        : {}),
      ...(query.universityLat !== undefined
        ? { universityLat: query.universityLat }
        : {}),
      ...(query.universityLon !== undefined
        ? { universityLon: query.universityLon }
        : {}),
    };

    try {
      const cacheKey = CacheCoalescer.keyFromObject('housing', query);
      return await this.coalescer.getOrCompute(
        cacheKey,
        (res) => (res['partial'] === true ? 30_000 : 120_000),
        async () => {
          const batch = await searchAcrossProviders({
        providers: this.suppliers,
        command,
        currency: query.currency,
        getCurrency: (offer) => offer.currency,
        getIdentity: (offer) => `${offer.supplier}:${offer.supplierOfferId}`,
        isCurrentlyValid: isStayOfferValid,
        isPriced: (offer) =>
          offer.pricingAvailable !== false &&
          offer.supplierBaseMinor + offer.mandatoryFeesMinor > 0n,
        normalizeCurrency: async (offer, targetCurrency) => {
          if (offer.pricingAvailable === false) {
            return { ...offer, currency: targetCurrency };
          }
          const origTotal = offer.supplierBaseMinor + offer.mandatoryFeesMinor;
          const convertedBase = await this.catalog.convertMinor(
            offer.supplierBaseMinor,
            offer.currency,
            targetCurrency,
          );
          const convertedFees = await this.catalog.convertMinor(
            offer.mandatoryFeesMinor,
            offer.currency,
            targetCurrency,
          );
          if (!convertedBase || !convertedFees) return null;
          const convDeposit =
            offer.depositMinor !== undefined
              ? (
                  await this.catalog.convertMinor(
                    offer.depositMinor,
                    offer.currency,
                    targetCurrency,
                  )
                )?.amountMinor
              : undefined;
          const convMonthly =
            offer.monthlyRentMinor !== undefined
              ? (
                  await this.catalog.convertMinor(
                    offer.monthlyRentMinor,
                    offer.currency,
                    targetCurrency,
                  )
                )?.amountMinor
              : undefined;
          const convUpfront =
            offer.upfrontMoveInMinor !== undefined
              ? (
                  await this.catalog.convertMinor(
                    offer.upfrontMoveInMinor,
                    offer.currency,
                    targetCurrency,
                  )
                )?.amountMinor
              : undefined;

          return {
            ...offer,
            originalCurrency: offer.currency,
            originalTotalMinor: origTotal,
            fxRateApplied: convertedBase.fxRateApplied,
            supplierBaseMinor: convertedBase.amountMinor,
            mandatoryFeesMinor: convertedFees.amountMinor,
            depositMinor: convDeposit,
            monthlyRentMinor: convMonthly,
            upfrontMoveInMinor: convUpfront,
            currency: targetCurrency,
          };
        },
      });

      const rule = this.feeRule();
      const applyCheckoutPricing = (
        offer: NormalizedStayOffer,
      ): NormalizedStayOffer => {
        if ((offer.bookingMode ?? 'DIRECT_IN_APP') !== 'DIRECT_IN_APP') {
          return offer;
        }
        const allIn = calculateAllInTotalMinor(
          offer.supplierBaseMinor,
          offer.mandatoryFeesMinor,
          0n,
          rule,
        );
        return {
          ...offer,
          supplierBaseMinor: allIn.presentedBaseMinor,
        };
      };

      const passesFilters = (offer: NormalizedStayOffer): boolean => {
        if (query.billsIncludedOnly && offer.billsIncluded !== true) {
          return false;
        }
        if (query.cancellableOnly && offer.cancellable !== true) {
          return false;
        }
        if (
          query.maxBudgetMinor !== undefined &&
          offer.pricingAvailable !== false
        ) {
          const total = offer.supplierBaseMinor + offer.mandatoryFeesMinor;
          const budgetTarget = offer.monthlyRentMinor ?? total;
          if (budgetTarget > BigInt(query.maxBudgetMinor)) return false;
        }
        return true;
      };

      const pricedOffers = batch.offers
        .map(applyCheckoutPricing)
        .filter(passesFilters);
      const directoryOffers = batch.directoryOffers.filter(passesFilters);

      const ranked = pricedOffers.map(toRankedOffer);
      const rankings = rankOffers(ranked, 'stay');
      const directoryRankings = buildDirectoryRankings(directoryOffers);
      const scores = bestValueScores(ranked, 'stay');
      const dealMetrics = computeMarketDealMetrics(ranked);
      const nights = daysBetween(query.checkIn, query.checkOut);

      return {
        searchedAt: batch.searchedAt,
        currency: query.currency,
        nights,
        partial: batch.partial,
        cityMeta: {
          slug: resolvedCity.slug,
          name: resolvedCity.name,
          countryCode: resolvedCity.countryCode,
          currency: resolvedCity.currency,
          lat: resolvedCity.lat,
          lon: resolvedCity.lon,
          avgMonthlyBudgetMinEur: cityCatalogMeta?.avgMonthlyBudgetMinEur ?? null,
          avgMonthlyBudgetMaxEur: cityCatalogMeta?.avgMonthlyBudgetMaxEur ?? null,
          relocationGuideUrl:
            cityCatalogMeta?.relocationGuideUrl ?? resolvedCity.relocationGuideUrl ?? null,
        },
        comparison: {
          method: 'all_in_stay_ecb_fx_normalized',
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
        offers: pricedOffers.map((offer) =>
          toStayOfferResponse(
            offer,
            scores.get(stayOfferId(offer)) ?? 0,
            dealMetrics.get(stayOfferId(offer)),
          ),
        ),
            directoryOffers: directoryOffers.map((offer) =>
              toStayOfferResponse(offer, 0),
            ),
          };
        },
      );
    } catch (error) {
      if (error instanceof SupplierSearchUnavailableError) {
        const notConfigured = error.code === 'SUPPLIERS_NOT_CONFIGURED';
        throw new ServiceUnavailableException({
          code: notConfigured
            ? 'LODGING_SUPPLIERS_NOT_CONFIGURED'
            : 'LODGING_SUPPLIERS_UNAVAILABLE',
          message: notConfigured
            ? 'No accommodation sources are active for this search.'
            : 'Every configured accommodation source failed for this search.',
          providers: error.providers,
        });
      }
      throw error;
    }
  }
}

function stayOfferId(offer: NormalizedStayOffer): string {
  return `${offer.supplier}:${offer.supplierOfferId}`;
}

function isStayOfferValid(offer: NormalizedStayOffer, now: Date): boolean {
  if (!/^[A-Z]{3}$/.test(offer.currency)) return false;
  if (offer.supplierBaseMinor < 0n || offer.mandatoryFeesMinor < 0n)
    return false;
  if (!offer.propertyName.trim()) return false;
  if (offer.rating !== undefined && (offer.rating < 0 || offer.rating > 10))
    return false;
  const expiresAt = Date.parse(offer.expiresAt);
  return Number.isFinite(expiresAt) && expiresAt > now.getTime();
}

function toRankedOffer(offer: NormalizedStayOffer): RankedOffer {
  return {
    id: stayOfferId(offer),
    totalMinor: offer.supplierBaseMinor + offer.mandatoryFeesMinor,
    cancellable: offer.cancellable,
    guestRating: offer.rating,
    stars: offer.stars,
  };
}

function toStayOfferResponse(
  offer: NormalizedStayOffer,
  valueScore: number,
  dealMetric?: DealMetric,
) {
  return {
    id: stayOfferId(offer),
    supplier: offer.supplier,
    supplierOfferId: offer.supplierOfferId,
    sourceKind: offer.sourceKind ?? 'LIVE_API',
    bookingMode: offer.bookingMode ?? 'DIRECT_IN_APP',
    pricingAvailable: offer.pricingAvailable ?? true,
    externalUrl: offer.externalUrl ?? null,
    checkedAt: offer.checkedAt,
    expiresAt: offer.expiresAt,
    currency: offer.currency,
    baseAmountMinor: offer.supplierBaseMinor.toString(),
    mandatoryFeesMinor: offer.mandatoryFeesMinor.toString(),
    totalAmountMinor: (
      offer.supplierBaseMinor + offer.mandatoryFeesMinor
    ).toString(),
    depositMinor: offer.depositMinor?.toString() ?? null,
    monthlyRentMinor: offer.monthlyRentMinor?.toString() ?? null,
    upfrontMoveInMinor: offer.upfrontMoveInMinor?.toString() ?? null,
    originalCurrency: offer.originalCurrency ?? null,
    originalTotalMinor: offer.originalTotalMinor?.toString() ?? null,
    fxRateApplied: offer.fxRateApplied ?? null,
    propertyName: offer.propertyName,
    propertyType: offer.propertyType ?? null,
    area: offer.area ?? null,
    address: offer.address ?? null,
    lat: offer.lat ?? null,
    lon: offer.lon ?? null,
    distanceToCenterKm: offer.distanceToCenterKm ?? null,
    distanceToUniversityKm: offer.distanceToUniversityKm ?? null,
    rating: offer.rating ?? null,
    stars: offer.stars ?? null,
    billsIncluded: offer.billsIncluded ?? null,
    cancellationPolicy: offer.cancellationPolicy ?? null,
    cancellable: offer.cancellable ?? null,
    roomDescription: offer.roomDescription ?? null,
    amenities: offer.amenities ?? [],
    photos: offer.photos ?? [],
    contactPhone: offer.contactPhone ?? null,
    contactEmail: offer.contactEmail ?? null,
    valueScore,
    dealLabel: dealMetric?.dealLabel ?? null,
    savingsPercentVsMedian: dealMetric?.savingsPercentVsMedian ?? null,
    cancellationTerms: offer.cancellationTerms,
    display: offer.displaySnapshot,
  };
}

function daysBetween(start: string, end: string): number {
  const startDate = Date.parse(`${start}T00:00:00Z`);
  const endDate = Date.parse(`${end}T00:00:00Z`);
  return Math.round((endDate - startDate) / 86_400_000);
}
