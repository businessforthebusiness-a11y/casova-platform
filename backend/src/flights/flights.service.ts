import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import { SUPPORTED_CITIES } from '../catalog/market-catalog.js';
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

@Injectable()
export class FlightsService {
  constructor(
    @Inject(FLIGHT_SUPPLIERS)
    private readonly suppliers: readonly FlightSupplierPort[],
    private readonly catalog: CatalogService,
  ) {}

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
      const batch = await searchAcrossProviders({
        providers: this.suppliers,
        command,
        currency: query.currency,
        getCurrency: (offer) => offer.price.currency,
        getIdentity: (offer) => `${offer.supplier}:${offer.supplierOfferId}`,
        isCurrentlyValid: isFlightOfferValid,
        normalizeCurrency: async (offer, targetCurrency) => {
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

      const filteredOffers = batch.offers.filter((offer) => {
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
      });

      const ranked = filteredOffers.map(toRankedOffer);
      const rankings = rankOffers(ranked);
      const scores = bestValueScores(ranked);

      return {
        searchedAt: batch.searchedAt,
        currency: query.currency,
        partial: batch.partial,
        nearbyAirports: nearbyAirportsFor(query.destination),
        comparison: {
          method: 'final_supplier_total_ecb_fx_normalized',
          bestValueWeights: rankings.bestValueWeights,
        },
        rankings: {
          cheapest: rankings.cheapest,
          bestValue: rankings.bestValue,
          goodDeals: rankings.goodDeals,
          premium: rankings.premium,
          highestPriced: rankings.highestPriced,
        },
        providers: batch.providers,
        offers: filteredOffers.map((offer) =>
          toFlightOfferResponse(offer, scores.get(offerId(offer)) ?? 0),
        ),
      };
    } catch (error) {
      if (error instanceof SupplierSearchUnavailableError) {
        const notConfigured = error.code === 'SUPPLIERS_NOT_CONFIGURED';
        throw new ServiceUnavailableException({
          code: notConfigured
            ? 'FLIGHT_SUPPLIERS_NOT_CONFIGURED'
            : 'FLIGHT_SUPPLIERS_UNAVAILABLE',
          message: notConfigured
            ? 'Live flight API keys (Duffel, Kiwi Tequila, Travelpayouts, or SerpApi) are not configured on this server yet.'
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
  const city = SUPPORTED_CITIES.find(
    (c) => c.primaryAirport === iata || c.nearbyAirports.includes(iata),
  );
  return city ? city.nearbyAirports : [iata];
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
) {
  const totalMinor = offer.price.amountMinor + offer.mandatoryFees.amountMinor;
  return {
    id: offerId(offer),
    supplier: offer.supplier,
    supplierOfferId: offer.supplierOfferId,
    sourceKind: offer.sourceKind ?? 'LIVE_API',
    bookingMode: offer.bookingMode ?? 'DIRECT_IN_APP',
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
    terms: offer.termsSnapshot,
    display: offer.displaySnapshot,
  };
}
