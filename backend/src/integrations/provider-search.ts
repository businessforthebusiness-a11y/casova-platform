export type ProviderSearchState =
  | 'SUCCESS'
  | 'PARTIAL'
  | 'NO_OFFERS'
  | 'TIMEOUT'
  | 'FAILED'
  | 'CURRENCY_MISMATCH'
  | 'NOT_CONFIGURED';

export interface ProviderSearchStatus {
  provider: string;
  state: ProviderSearchState;
  offerCount: number;
  durationMs: number;
  errorCode?: string;
}

export interface SearchProvider<TCommand, TOffer> {
  readonly id: string;
  isEnabled?(): boolean;
  search(command: TCommand, signal: AbortSignal): Promise<readonly TOffer[]>;
}

export interface ProviderSearchBatch<TOffer> {
  offers: TOffer[];
  directoryOffers: TOffer[];
  providers: ProviderSearchStatus[];
  partial: boolean;
  searchedAt: string;
}

export class SupplierSearchUnavailableError extends Error {
  constructor(
    readonly code: 'SUPPLIERS_NOT_CONFIGURED' | 'ALL_SUPPLIERS_FAILED',
    readonly providers: ProviderSearchStatus[],
  ) {
    super(code);
    this.name = 'SupplierSearchUnavailableError';
  }
}

interface SupplierSearchOptions<TCommand, TOffer> {
  providers: readonly SearchProvider<TCommand, TOffer>[];
  command: TCommand;
  currency: string;
  getCurrency: (offer: TOffer) => string;
  getIdentity: (offer: TOffer) => string;
  isCurrentlyValid: (offer: TOffer, now: Date) => boolean;
  isPriced?: (offer: TOffer) => boolean;
  normalizeCurrency?: (
    offer: TOffer,
    targetCurrency: string,
  ) => Promise<TOffer | null>;
  timeoutMs?: number;
}

export async function searchAcrossProviders<TCommand, TOffer>(
  options: SupplierSearchOptions<TCommand, TOffer>,
): Promise<ProviderSearchBatch<TOffer>> {
  const searchedAt = new Date();
  const timeoutMs = options.timeoutMs ?? 12_000;
  const activeProviders = options.providers.filter(
    (provider) => !provider.isEnabled || provider.isEnabled(),
  );
  const disabledProviders: ProviderSearchStatus[] = options.providers
    .filter((provider) => provider.isEnabled && !provider.isEnabled())
    .map((provider) => ({
      provider: provider.id,
      state: 'NOT_CONFIGURED',
      offerCount: 0,
      durationMs: 0,
      errorCode: 'API_KEY_NOT_CONFIGURED',
    }));

  if (activeProviders.length === 0) {
    throw new SupplierSearchUnavailableError(
      'SUPPLIERS_NOT_CONFIGURED',
      disabledProviders,
    );
  }

  const settled = await Promise.all(
    activeProviders.map(async (provider) => {
      const startedAt = Date.now();
      const controller = new AbortController();
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeout = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            controller.abort();
            reject(new Error('SUPPLIER_TIMEOUT'));
          }, timeoutMs);
        });
        const result = await Promise.race([
          provider.search(options.command, controller.signal),
          timeout,
        ]);

        const priced = new Map<string, TOffer>();
        const directory = new Map<string, TOffer>();
        let currencyMismatch = false;

        for (const rawOffer of result) {
          let offer: TOffer | null = rawOffer;
          if (
            options.getCurrency(offer).toUpperCase() !==
            options.currency.toUpperCase()
          ) {
            if (options.normalizeCurrency) {
              offer = await options.normalizeCurrency(offer, options.currency);
            } else {
              offer = null;
            }
            if (!offer) {
              currencyMismatch = true;
              continue;
            }
          }
          if (!options.isCurrentlyValid(offer, searchedAt)) continue;
          const id = options.getIdentity(offer);
          if (options.isPriced && !options.isPriced(offer)) {
            directory.set(id, offer);
          } else {
            priced.set(id, offer);
          }
        }

        const pricedList = [...priced.values()];
        const directoryList = [...directory.values()];
        const totalFound = pricedList.length + directoryList.length;

        return {
          offers: pricedList,
          directoryOffers: directoryList,
          status: {
            provider: provider.id,
            state: currencyMismatch
              ? totalFound > 0
                ? ('PARTIAL' as const)
                : ('CURRENCY_MISMATCH' as const)
              : totalFound > 0
                ? ('SUCCESS' as const)
                : ('NO_OFFERS' as const),
            offerCount: totalFound,
            durationMs: Date.now() - startedAt,
            ...(currencyMismatch
              ? { errorCode: 'OFFER_CURRENCY_NOT_COMPARABLE' }
              : {}),
          },
        };
      } catch (error) {
        const timedOut =
          error instanceof Error && error.message === 'SUPPLIER_TIMEOUT';
        return {
          offers: [] as TOffer[],
          directoryOffers: [] as TOffer[],
          status: {
            provider: provider.id,
            state: timedOut ? ('TIMEOUT' as const) : ('FAILED' as const),
            offerCount: 0,
            durationMs: Date.now() - startedAt,
            errorCode: timedOut
              ? 'SUPPLIER_TIMEOUT'
              : 'SUPPLIER_REQUEST_FAILED',
          },
        };
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
      }
    }),
  );

  const offers = settled.flatMap((result) => result.offers);
  const directoryOffers = settled.flatMap((result) => result.directoryOffers);
  const providers = [...settled.map((result) => result.status), ...disabledProviders];
  const successfulProviderCount = settled.filter((result) =>
    ['SUCCESS', 'PARTIAL', 'NO_OFFERS', 'CURRENCY_MISMATCH'].includes(
      result.status.state,
    ),
  ).length;

  if (successfulProviderCount === 0) {
    throw new SupplierSearchUnavailableError('ALL_SUPPLIERS_FAILED', providers);
  }

  return {
    offers,
    directoryOffers,
    providers,
    partial: settled.some((result) =>
      ['FAILED', 'TIMEOUT', 'PARTIAL', 'CURRENCY_MISMATCH'].includes(
        result.status.state,
      ),
    ),
    searchedAt: searchedAt.toISOString(),
  };
}

export interface RankedOffer {
  id: string;
  totalMinor: bigint;
  cabinClass?: string;
  durationMinutes?: number;
  stops?: number;
  baggageIncluded?: boolean;
  cancellable?: boolean;
  guestRating?: number;
  stars?: number;
}

export interface OfferRankings {
  cheapest: string[];
  bestValue: string[];
  goodDeals: string[];
  premium: string[];
  highestPriced: string[];
  bestValueWeights: {
    price: number;
    duration: number;
    stops: number;
    baggage: number;
    flexibility: number;
    rating: number;
  };
}

export type RankingKind = 'flight' | 'stay';

const bestValueWeights: Record<RankingKind, OfferRankings['bestValueWeights']> =
  {
    flight: {
      price: 0.45,
      duration: 0.2,
      stops: 0.15,
      baggage: 0.1,
      flexibility: 0.1,
      rating: 0,
    },
    stay: {
      price: 0.5,
      duration: 0,
      stops: 0,
      baggage: 0,
      flexibility: 0.2,
      rating: 0.3,
    },
  };

export function rankOffers(
  offers: readonly RankedOffer[],
  kind: RankingKind = 'flight',
): OfferRankings {
  const cheapest = [...offers].sort(comparePriceAscending);
  const highestPriced = [...offers].sort(comparePriceDescending);
  const sortedPrices = cheapest.map((o) => o.totalMinor);
  const p15 =
    sortedPrices[Math.floor(sortedPrices.length * 0.15)] ?? sortedPrices[0] ?? 0n;
  const p75 =
    sortedPrices[Math.min(sortedPrices.length - 1, Math.floor(sortedPrices.length * 0.75))] ??
    sortedPrices[sortedPrices.length - 1] ??
    0n;

  const explicitPremium =
    kind === 'flight'
      ? offers
          .filter((offer) =>
            ['PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'].includes(
              offer.cabinClass ?? '',
            ),
          )
          .sort(comparePriceAscending)
      : offers
          .filter(
            (offer) =>
              (offer.guestRating ?? 0) >= 8.0 || (offer.stars ?? 0) >= 4,
          )
          .sort(
            (left, right) =>
              (right.guestRating ?? right.stars ?? 0) -
                (left.guestRating ?? left.stars ?? 0) ||
              comparePriceAscending(left, right),
          );

  const premium =
    explicitPremium.length > 0
      ? explicitPremium
      : offers
          .filter((offer) => offer.totalMinor >= p75)
          .sort(comparePriceDescending);

  const scores = bestValueScores(offers, kind);
  const bestValue = [...offers].sort((left, right) => {
    const difference = (scores.get(right.id) ?? 0) - (scores.get(left.id) ?? 0);
    return difference || comparePriceAscending(left, right);
  });

  // "Good deals" (الأسعار الكويسة): fair mid-band price combined with quality/flexibility signals.
  const goodDealCandidates = bestValue.filter((offer) => {
    const inMidPriceBand =
      sortedPrices.length < 4 ||
      (offer.totalMinor >= p15 && offer.totalMinor <= p75);
    const hasQualitySignal =
      kind === 'flight'
        ? (offer.stops ?? 1) <= 1 || offer.baggageIncluded === true || offer.cancellable === true
        : (offer.guestRating ?? 7.5) >= 7.0 || offer.cancellable === true;
    return inMidPriceBand && hasQualitySignal;
  });
  const goodDeals = (goodDealCandidates.length > 0 ? goodDealCandidates : bestValue);

  return {
    cheapest: cheapest.map((offer) => offer.id),
    bestValue: bestValue.map((offer) => offer.id),
    goodDeals: goodDeals.map((offer) => offer.id),
    premium: premium.map((offer) => offer.id),
    highestPriced: highestPriced.map((offer) => offer.id),
    bestValueWeights: bestValueWeights[kind],
  };
}

export function bestValueScore(
  offer: RankedOffer,
  offers: readonly RankedOffer[],
  kind: RankingKind = 'flight',
): number {
  return bestValueScores(offers, kind).get(offer.id) ?? 0;
}

export function bestValueScores(
  offers: readonly RankedOffer[],
  kind: RankingKind = 'flight',
): Map<string, number> {
  const weights = bestValueWeights[kind];
  const totalMin = offers.reduce(
    (min, offer) => (offer.totalMinor < min ? offer.totalMinor : min),
    offers[0]?.totalMinor ?? 0n,
  );
  const totalMax = offers.reduce(
    (max, offer) => (offer.totalMinor > max ? offer.totalMinor : max),
    offers[0]?.totalMinor ?? 0n,
  );
  const priceScore = (total: bigint): number => {
    if (totalMax <= totalMin) return 1;
    const range = totalMax - totalMin;
    const precision = 1_000_000n;
    const normalized =
      Number(((total - totalMin) * precision) / range) / Number(precision);
    return 1 - normalized;
  };
  const durations = offers.flatMap((offer) =>
    offer.durationMinutes === undefined ? [] : [offer.durationMinutes],
  );
  const stops = offers.flatMap((offer) =>
    offer.stops === undefined ? [] : [offer.stops],
  );
  const ratings = offers.flatMap((offer) =>
    offer.guestRating === undefined ? [] : [offer.guestRating],
  );
  const durationScore = scoreRange(durations);
  const stopsScore = scoreRange(stops);
  const ratingScore = scoreRange(ratings, true);

  return new Map(
    offers.map((offer) => {
      const price = priceScore(offer.totalMinor);
      const duration = durationScore(offer.durationMinutes);
      const stopScore = stopsScore(offer.stops);
      const baggage =
        offer.baggageIncluded === undefined
          ? 0.5
          : offer.baggageIncluded
            ? 1
            : 0;
      const flexibility =
        offer.cancellable === undefined ? 0.5 : offer.cancellable ? 1 : 0;
      const rating = ratingScore(offer.guestRating);
      const score =
        price * weights.price +
        duration * weights.duration +
        stopScore * weights.stops +
        baggage * weights.baggage +
        flexibility * weights.flexibility +
        rating * weights.rating;
      return [offer.id, Math.round(score * 100)];
    }),
  );
}

function scoreRange(
  values: readonly number[],
  higherIsBetter = false,
): (value?: number) => number {
  if (values.length === 0) return () => 0.5;
  let min = values[0];
  let max = values[0];
  for (const value of values.slice(1)) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (max === min) return () => 1;
  return (value) => {
    if (value === undefined) return 0.5;
    const normalized = (value - min) / (max - min);
    return higherIsBetter ? normalized : 1 - normalized;
  };
}

function comparePriceAscending(left: RankedOffer, right: RankedOffer): number {
  return left.totalMinor < right.totalMinor
    ? -1
    : left.totalMinor > right.totalMinor
      ? 1
      : left.id.localeCompare(right.id);
}

function comparePriceDescending(left: RankedOffer, right: RankedOffer): number {
  return comparePriceAscending(right, left);
}
