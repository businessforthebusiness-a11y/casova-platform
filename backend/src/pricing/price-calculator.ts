export interface PlatformFeeRule {
  feeBps: bigint;
  minFeeMinor: bigint;
  maxFeeMinor?: bigint;
}

export interface AllInPriceBreakdown {
  supplierBaseMinor: bigint;
  mandatoryFeesMinor: bigint;
  selectedExtrasMinor: bigint;
  platformFeeMinor: bigint;
  /** Traveler-facing base including platform service margin cleanly inside the rate. */
  presentedBaseMinor: bigint;
  totalMinor: bigint;
}

/**
 * Computes the server-owned platform margin from the supplier gross amount.
 * Never exposed as a separate commission fee in public search/quote UI responses.
 */
export function calculatePlatformFeeMinor(
  supplierGrossMinor: bigint,
  rule: PlatformFeeRule,
): bigint {
  if (rule.feeBps <= 0n || supplierGrossMinor <= 0n) {
    return 0n;
  }
  const scaled = (supplierGrossMinor * rule.feeBps) / 10_000n;
  let fee = scaled > rule.minFeeMinor ? scaled : rule.minFeeMinor;
  if (rule.maxFeeMinor !== undefined && rule.maxFeeMinor > 0n && fee > rule.maxFeeMinor) {
    fee = rule.maxFeeMinor;
  }
  return fee;
}

export function calculateAllInTotalMinor(
  supplierBaseMinor: bigint,
  mandatoryFeesMinor: bigint,
  selectedExtrasMinor: bigint,
  rule: PlatformFeeRule,
): AllInPriceBreakdown {
  const gross = supplierBaseMinor + mandatoryFeesMinor;
  const platformFeeMinor = calculatePlatformFeeMinor(gross, rule);
  const presentedBaseMinor = supplierBaseMinor + platformFeeMinor;
  const totalMinor = gross + selectedExtrasMinor + platformFeeMinor;
  return {
    supplierBaseMinor,
    mandatoryFeesMinor,
    selectedExtrasMinor,
    platformFeeMinor,
    presentedBaseMinor,
    totalMinor,
  };
}

export interface DealMetric {
  dealLabel: 'BEST_BARGAIN' | 'FAIR_DEAL' | 'STANDARD' | 'PREMIUM_TIER';
  savingsPercentVsMedian: number | null;
}

/**
 * Purely mathematical deal comparison against the actual median price returned in a search batch.
 */
export function computeMarketDealMetrics(
  offers: readonly { id: string; totalMinor: bigint }[],
): Map<string, DealMetric> {
  const map = new Map<string, DealMetric>();
  if (offers.length === 0) return map;
  const sorted = [...offers]
    .map((o) => o.totalMinor)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0n;
  const p25 = sorted[Math.floor(sorted.length * 0.25)] ?? sorted[0] ?? 0n;
  const p75 =
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))] ??
    sorted[sorted.length - 1] ??
    0n;

  for (const offer of offers) {
    let savingsPercentVsMedian: number | null = null;
    if (median > 0n && offer.totalMinor < median && offers.length >= 3) {
      const diffPct = Number(((median - offer.totalMinor) * 100n) / median);
      if (diffPct >= 3) savingsPercentVsMedian = diffPct;
    }

    let dealLabel: DealMetric['dealLabel'] = 'STANDARD';
    if (offer.totalMinor <= p25) {
      dealLabel = 'BEST_BARGAIN';
    } else if (offer.totalMinor <= median) {
      dealLabel = 'FAIR_DEAL';
    } else if (offer.totalMinor >= p75 && offers.length >= 3) {
      dealLabel = 'PREMIUM_TIER';
    }

    map.set(offer.id, { dealLabel, savingsPercentVsMedian });
  }

  return map;
}

export interface DirectoryRankings {
  cheapest: string[];
  bestValue: string[];
  goodDeals: string[];
  premium: string[];
  highestPriced: string[];
}

export function buildDirectoryRankings(
  directoryOffers: readonly {
    supplier: string;
    supplierOfferId: string;
    displaySnapshot?: Record<string, unknown>;
  }[],
): DirectoryRankings {
  const tiers: DirectoryRankings = {
    cheapest: [],
    bestValue: [],
    goodDeals: [],
    premium: [],
    highestPriced: [],
  };

  for (const offer of directoryOffers) {
    const id = `${offer.supplier}:${offer.supplierOfferId}`;
    const snap = offer.displaySnapshot;
    const listedTiers = Array.isArray(snap?.tiers)
      ? (snap.tiers as unknown[]).filter(
          (item): item is keyof DirectoryRankings =>
            typeof item === 'string' && item in tiers,
        )
      : [];
    const hint = snap?.tierHint;
    if (listedTiers.length > 0) {
      for (const tier of listedTiers) {
        if (!tiers[tier].includes(id)) tiers[tier].push(id);
      }
    } else if (typeof hint === 'string' && hint in tiers) {
      tiers[hint as keyof DirectoryRankings].push(id);
    } else {
      tiers.bestValue.push(id);
    }
  }

  return tiers;
}
