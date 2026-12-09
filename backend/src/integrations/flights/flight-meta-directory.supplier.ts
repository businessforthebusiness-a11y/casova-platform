import { Injectable } from '@nestjs/common';
import { GLOBAL_AIRPORT_BY_IATA } from '../../catalog/global-airports.js';
import {
  type AirportDescriptor,
  haversineKm,
} from '../../catalog/market-catalog.js';
import type {
  FlightSearchCommand,
  FlightSupplierPort,
  NormalizedFlightOffer,
  SupplierBookingResult,
} from '../flight-supplier.port.js';
import { plusMinutesIso } from '../money-utils.js';

export type OfferTierHint =
  | 'cheapest'
  | 'bestValue'
  | 'goodDeals'
  | 'premium'
  | 'highestPriced';

export interface FlightPortalEntry {
  readonly idSuffix: string;
  readonly portalName: string;
  readonly badge: string;
  readonly summary: string;
  readonly tierHint: OfferTierHint;
  readonly tiers: readonly OfferTierHint[];
  readonly originCode: string;
  readonly destinationCode: string;
  readonly cabinClass: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST';
  readonly baggageSummary: string;
  readonly cancellable: boolean;
  readonly externalUrl: string;
}

const EURO_CORRIDOR_COUNTRIES = new Set([
  'IT',
  'FR',
  'GB',
  'ES',
  'DE',
  'NL',
  'AT',
  'CH',
  'PT',
]);

@Injectable()
export class FlightMetaDirectorySupplier implements FlightSupplierPort {
  readonly id = 'flight_meta_directory';

  isEnabled(): boolean {
    return true;
  }

  async search(
    command: FlightSearchCommand,
    _signal: AbortSignal,
  ): Promise<NormalizedFlightOffer[]> {
    const checkedAt = new Date();
    const expiresAt = plusMinutesIso(checkedAt, 60);
    const origin = command.origin.trim().toUpperCase();
    const destination = command.destination.trim().toUpperCase();
    const cabin = command.cabinClass ?? 'ECONOMY';

    const originDesc = GLOBAL_AIRPORT_BY_IATA[origin];
    const destDesc = GLOBAL_AIRPORT_BY_IATA[destination];
    const intel = this.computeRouteIntel(origin, destination, originDesc, destDesc);
    const portals = this.buildGlobalPortals(
      command,
      origin,
      destination,
      cabin,
      originDesc,
      destDesc,
      intel,
    );

    const depIso = `${command.departureDate}T09:00:00Z`;
    const arrDate = new Date(
      new Date(depIso).getTime() + intel.estimatedMinutes * 60_000,
    ).toISOString();

    return portals.map((portal) => ({
      supplier: this.id,
      supplierOfferId: `${origin}-${destination}-${portal.idSuffix}`,
      sourceKind: 'OPEN_DIRECTORY',
      bookingMode: 'EXTERNAL_REFERRAL',
      externalUrl: portal.externalUrl,
      checkedAt: checkedAt.toISOString(),
      expiresAt,
      price: { amountMinor: 0n, currency: command.currency },
      mandatoryFees: { amountMinor: 0n, currency: command.currency },
      cabinClass: portal.cabinClass,
      durationMinutes: intel.estimatedMinutes,
      stops: intel.distanceKm !== undefined && intel.distanceKm > 5500 ? 1 : 0,
      baggageIncluded:
        portal.cabinClass === 'BUSINESS' || portal.cabinClass === 'FIRST',
      cancellable: portal.cancellable,
      baggageSummary: portal.baggageSummary,
      segments: [
        {
          origin: portal.originCode,
          destination: portal.destinationCode,
          marketingCarrier: portal.portalName,
          flightNumber: portal.badge,
          departureAt: depIso,
          arrivalAt: arrDate,
          durationMinutes: intel.estimatedMinutes,
        },
      ],
      termsSnapshot: {
        livePricingRequiresSupplierKey: true,
        multiPortalRedirect: true,
        tierHint: portal.tierHint,
        tiers: portal.tiers,
        recommendedCarriers: intel.carriers,
        budgetHubPair:
          portal.originCode !== origin || portal.destinationCode !== destination
            ? `${portal.originCode}->${portal.destinationCode}`
            : null,
      },
      displaySnapshot: {
        airline: portal.portalName,
        flightNumber: portal.badge,
        portalName: portal.portalName,
        badge: portal.badge,
        summary: portal.summary,
        tierHint: portal.tierHint,
        tiers: portal.tiers,
        originCode: portal.originCode,
        destinationCode: portal.destinationCode,
        distanceKm: intel.distanceKm,
        estimatedDurationMinutes: intel.estimatedMinutes,
        co2Kg: intel.co2Kg,
        recommendedCarriers: intel.carriers,
        cabinClass: portal.cabinClass,
        secondaryOrigin: intel.budgetOrigin,
        secondaryDestination: intel.budgetDestination,
      },
    }));
  }

  private computeRouteIntel(
    origin: string,
    destination: string,
    originDesc?: AirportDescriptor,
    destDesc?: AirportDescriptor,
  ): {
    distanceKm?: number;
    estimatedMinutes: number;
    co2Kg: number;
    carriers: readonly string[];
    budgetOrigin?: string;
    budgetDestination?: string;
    euroRailCandidate: boolean;
  } {
    const distanceKm =
      originDesc && destDesc
        ? Math.round(haversineKm(originDesc.lat, originDesc.lon, destDesc.lat, destDesc.lon))
        : undefined;
    const estimatedMinutes =
      distanceKm !== undefined
        ? Math.max(55, Math.round((distanceKm / 780) * 60 + 35))
        : 185;
    const co2Kg =
      distanceKm !== undefined ? Math.max(28, Math.round(distanceKm * 0.115)) : 195;

    const carrierSet = new Set<string>([
      ...(originDesc?.flagCarriers ?? []),
      ...(destDesc?.flagCarriers ?? []),
    ]);
    if (carrierSet.size === 0) {
      carrierSet.add('International Full-Service & Low-Cost Carriers');
    }

    const budgetOrigin = this.findBudgetHub(origin, originDesc);
    const budgetDestination = this.findBudgetHub(destination, destDesc);

    const euroRailCandidate = Boolean(
      distanceKm !== undefined &&
        distanceKm > 0 &&
        distanceKm <= 1400 &&
        originDesc &&
        destDesc &&
        EURO_CORRIDOR_COUNTRIES.has(originDesc.countryCode) &&
        EURO_CORRIDOR_COUNTRIES.has(destDesc.countryCode),
    );

    return {
      distanceKm,
      estimatedMinutes,
      co2Kg,
      carriers: [...carrierSet].slice(0, 6),
      budgetOrigin,
      budgetDestination,
      euroRailCandidate,
    };
  }

  private findBudgetHub(
    code: string,
    desc?: AirportDescriptor,
  ): string | undefined {
    if (!desc) return undefined;
    for (const candidate of desc.nearbyAirports) {
      if (candidate !== code && GLOBAL_AIRPORT_BY_IATA[candidate]?.budgetHub) {
        return candidate;
      }
    }
    return undefined;
  }

  private buildGlobalPortals(
    command: FlightSearchCommand,
    origin: string,
    destination: string,
    cabin: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST',
    originDesc: AirportDescriptor | undefined,
    destDesc: AirportDescriptor | undefined,
    intel: ReturnType<FlightMetaDirectorySupplier['computeRouteIntel']>,
  ): FlightPortalEntry[] {
    const dep = command.departureDate;
    const ret = command.returnDate;
    const pax = Math.max(1, command.travellers);
    const cur = command.currency.toUpperCase();
    const carriersLine = intel.carriers.slice(0, 4).join(', ');
    const budgetOrig = intel.budgetOrigin ?? origin;
    const budgetDest = intel.budgetDestination ?? destination;
    const hasBudgetHubPair =
      budgetOrig !== origin || budgetDest !== destination;

    const portals: FlightPortalEntry[] = [
      // ── CHEAPEST & BUDGET HACKS ──────────────────────────────────────────────
      {
        idSuffix: 'kiwi-budget',
        portalName: 'Kiwi.com Virtual Interlining',
        badge: 'CHEAPEST RADAR',
        summary:
          `Low-cost airlines & self-transfer savings ${origin}->${destination} · Check ${carriersLine}`,
        tierHint: 'cheapest',
        tiers: ['cheapest', 'goodDeals'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: 'ECONOMY',
        baggageSummary: 'Personal item baseline · verify add-on bag fees on Kiwi',
        cancellable: false,
        externalUrl: this.kiwiUrl(origin, destination, dep, ret, pax, cur, 'ECONOMY'),
      },
      {
        idSuffix: 'skyscanner-low',
        portalName: 'Skyscanner Cheapest Fares',
        badge: 'LOWEST FARE',
        summary: `Compares OTAs + ultra-low-cost airlines for ${origin}->${destination} (${pax} pax, ${cur})`,
        tierHint: 'cheapest',
        tiers: ['cheapest', 'bestValue'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: cabin,
        baggageSummary: 'Economy cabin bag varies by carrier',
        cancellable: false,
        externalUrl: this.skyscannerUrl(origin, destination, dep, ret, pax, cabin, cur),
      },
      {
        idSuffix: 'aviasales-budget',
        portalName: 'Aviasales Multi-OTA Scanner',
        badge: 'FLASH DEALS',
        summary: `Scans regional & global budget ticketing agencies for ${origin}->${destination}`,
        tierHint: 'cheapest',
        tiers: ['cheapest', 'goodDeals'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: 'ECONOMY',
        baggageSummary: 'Check fare family on provider before checkout',
        cancellable: false,
        externalUrl: this.aviasalesUrl(origin, destination, dep, ret, pax, cur),
      },

      // ── BEST VALUE (BALANCED TIME, STOPS & RELIABILITY) ─────────────────────
      {
        idSuffix: 'google-flights',
        portalName: 'Google Flights Direct & Best Value',
        badge: 'BEST VALUE',
        summary:
          `Fastest nonstop & reliable 1-stop matrix · Key carriers: ${carriersLine}`,
        tierHint: 'bestValue',
        tiers: ['bestValue', 'cheapest', 'goodDeals'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: cabin,
        baggageSummary: 'Standard carry-on & checked bag comparison shown per fare',
        cancellable: false,
        externalUrl: this.googleFlightsUrl(origin, destination, dep, ret, pax, cabin, cur),
      },
      {
        idSuffix: 'kayak-smart',
        portalName: 'Kayak Smart Mix & Hacker Fares',
        badge: 'SMART MIX',
        summary: `Pairs two one-way tickets across carriers when roundtrip costs more (${origin}->${destination})`,
        tierHint: 'bestValue',
        tiers: ['bestValue', 'goodDeals', 'premium'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: cabin,
        baggageSummary: 'Mixed-carrier rules shown per leg',
        cancellable: false,
        externalUrl: this.kayakUrl(origin, destination, dep, ret, pax, cabin),
      },
      {
        idSuffix: 'flag-carrier-direct',
        portalName: `${originDesc?.flagCarriers[0] ?? destDesc?.flagCarriers[0] ?? 'Airline'} Official Direct Guide`,
        badge: 'CARRIER DIRECT',
        summary:
          `Compare official carrier site baggage & free date-change protection (${carriersLine})`,
        tierHint: 'bestValue',
        tiers: ['bestValue', 'premium'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: cabin,
        baggageSummary: 'Full carrier loyalty miles & standard cabin rules',
        cancellable: true,
        externalUrl: this.googleFlightsUrl(origin, destination, dep, ret, pax, cabin, cur),
      },

      // ── GOOD DEALS (FLEXIBLE DATES & REGIONAL SPECIALISTS) ───────────────────
      {
        idSuffix: 'momondo-flex',
        portalName: 'Momondo Flexible ±3 Days Calendar',
        badge: 'PRICE CALENDAR',
        summary: `Spot off-peak departure days & mid-week fare drops on ${origin}->${destination}`,
        tierHint: 'goodDeals',
        tiers: ['goodDeals', 'cheapest', 'bestValue'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: cabin,
        baggageSummary: 'Filterable with/without checked luggage',
        cancellable: false,
        externalUrl: this.momondoUrl(origin, destination, dep, ret, pax, cabin),
      },
      {
        idSuffix: 'wego-global',
        portalName: 'Wego MENA & Global Fare Finder',
        badge: 'REGIONAL DEALS',
        summary: `Strong regional inventory for Middle East, Europe, Asia & global corridors (${origin}->${destination})`,
        tierHint: 'goodDeals',
        tiers: ['goodDeals', 'cheapest', 'bestValue'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: cabin,
        baggageSummary: 'Regional carrier + OTA bundle policies displayed',
        cancellable: false,
        externalUrl: this.wegoUrl(origin, destination, dep, ret, pax, cabin, cur),
      },

      // ── PREMIUM & BUSINESS CLASS ────────────────────────────────────────────
      {
        idSuffix: 'google-business',
        portalName: 'Google Flights Business & Premium Cabin',
        badge: 'BUSINESS CLASS',
        summary: `Lie-flat Business & Premium Economy fares with lounge access (${carriersLine})`,
        tierHint: 'premium',
        tiers: ['premium', 'bestValue'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: 'BUSINESS',
        baggageSummary: 'Priority check-in · Lounge access · 2x32kg checked baggage typical',
        cancellable: true,
        externalUrl: this.googleFlightsUrl(
          origin,
          destination,
          dep,
          ret,
          pax,
          'BUSINESS',
          cur,
        ),
      },
      {
        idSuffix: 'skyscanner-premium',
        portalName: 'Skyscanner Premium & Lounge Fares',
        badge: 'PREMIUM CABIN',
        summary: `Compare Business & Premium Economy deals across global alliances (${origin}->${destination})`,
        tierHint: 'premium',
        tiers: ['premium'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: 'BUSINESS',
        baggageSummary: 'Generous checked & cabin luggage + priority boarding',
        cancellable: true,
        externalUrl: this.skyscannerUrl(
          origin,
          destination,
          dep,
          ret,
          pax,
          'BUSINESS',
          cur,
        ),
      },

      // ── HIGHEST PRICED / FIRST CLASS & FULL FLEX ───────────────────────────
      {
        idSuffix: 'google-first',
        portalName: 'Google Flights First Class & VIP Suites',
        badge: 'FIRST CLASS',
        summary: `Top-tier First Class & fully refundable executive tickets (${origin}->${destination})`,
        tierHint: 'highestPriced',
        tiers: ['highestPriced', 'premium'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: 'FIRST',
        baggageSummary: 'Full-Flex refundable · Chauffeur / First lounge · Max luggage allowance',
        cancellable: true,
        externalUrl: this.googleFlightsUrl(
          origin,
          destination,
          dep,
          ret,
          pax,
          'FIRST',
          cur,
        ),
      },
      {
        idSuffix: 'kayak-first-flex',
        portalName: 'Kayak First Class & Full-Flex Matrix',
        badge: 'VIP FULL-FLEX',
        summary: `Highest tier refundable executive suites & flexible same-day rebooking (${origin}->${destination})`,
        tierHint: 'highestPriced',
        tiers: ['highestPriced', 'premium'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: 'FIRST',
        baggageSummary: 'Free changes & cancellation · Multi-piece priority baggage',
        cancellable: true,
        externalUrl: this.kayakUrl(origin, destination, dep, ret, pax, 'FIRST'),
      },
    ];

    if (hasBudgetHubPair) {
      portals.splice(1, 0, {
        idSuffix: 'budget-hub-pair',
        portalName: `Secondary Budget Airport (${budgetOrig} -> ${budgetDest})`,
        badge: 'AIRPORT HACK',
        summary:
          `Alternative low-cost airport corridor (${budgetOrig} to ${budgetDest}) often 20-55% cheaper than primary hubs`,
        tierHint: 'cheapest',
        tiers: ['cheapest', 'goodDeals'],
        originCode: budgetOrig,
        destinationCode: budgetDest,
        cabinClass: 'ECONOMY',
        baggageSummary: 'Ultra-low-cost hub · check airport train/bus transfer time',
        cancellable: false,
        externalUrl: this.kiwiUrl(
          budgetOrig,
          budgetDest,
          dep,
          ret,
          pax,
          cur,
          'ECONOMY',
        ),
      });
    }

    if (intel.euroRailCandidate) {
      portals.splice(5, 0, {
        idSuffix: 'omio-air-rail',
        portalName: 'Omio Air + High-Speed Rail Compare',
        badge: 'FLIGHT VS RAIL',
        summary:
          `Route ~${intel.distanceKm ?? 800} km across Europe/UK — compare city-center rail against airport flights`,
        tierHint: 'goodDeals',
        tiers: ['goodDeals', 'cheapest', 'bestValue'],
        originCode: origin,
        destinationCode: destination,
        cabinClass: cabin,
        baggageSummary: 'Rail includes 2 bags + zero airport transfer fees',
        cancellable: true,
        externalUrl: `https://www.omio.com/search?departure=${encodeURIComponent(origin)}&arrival=${encodeURIComponent(destination)}&departure_date=${encodeURIComponent(dep)}`,
      });
    }

    return portals;
  }

  private googleFlightsUrl(
    origin: string,
    destination: string,
    dep: string,
    ret: string | undefined,
    pax: number,
    cabin: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST',
    currency: string,
  ): string {
    const cabinClause =
      cabin === 'FIRST'
        ? ' first class'
        : cabin === 'BUSINESS'
          ? ' business class'
          : cabin === 'PREMIUM_ECONOMY'
            ? ' premium economy'
            : '';
    const datePart = ret ? `${dep} through ${ret}` : `${dep} oneway`;
    const query = `Flights to ${destination} from ${origin} on ${datePart} for ${pax} adults${cabinClause}`;
    return `https://www.google.com/travel/flights?q=${encodeURIComponent(query)}&curr=${encodeURIComponent(currency)}`;
  }

  private skyscannerUrl(
    origin: string,
    destination: string,
    dep: string,
    ret: string | undefined,
    pax: number,
    cabin: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST',
    currency: string,
  ): string {
    const depCompact = dep.replace(/-/g, '').slice(2);
    const retCompact = ret ? `/${ret.replace(/-/g, '').slice(2)}` : '';
    const skyCabin =
      cabin === 'FIRST'
        ? 'first'
        : cabin === 'BUSINESS'
          ? 'business'
          : cabin === 'PREMIUM_ECONOMY'
            ? 'premiumeconomy'
            : 'economy';
    return `https://www.skyscanner.net/transport/flights/${origin.toLowerCase()}/${destination.toLowerCase()}/${depCompact}${retCompact}/?adults=${pax}&cabinclass=${skyCabin}&currency=${encodeURIComponent(currency)}`;
  }

  private kiwiUrl(
    origin: string,
    destination: string,
    dep: string,
    ret: string | undefined,
    pax: number,
    currency: string,
    cabin: string,
  ): string {
    const retParam = ret ?? 'no-return';
    const kiwiCabin = cabin === 'BUSINESS' ? 'C' : cabin === 'FIRST' ? 'F' : 'M';
    return `https://www.kiwi.com/en/search/results/${encodeURIComponent(origin)}/${encodeURIComponent(destination)}/${dep}/${retParam}?adults=${pax}&cabinClass=${kiwiCabin}&currency=${encodeURIComponent(currency)}`;
  }

  private kayakUrl(
    origin: string,
    destination: string,
    dep: string,
    ret: string | undefined,
    pax: number,
    cabin: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST',
  ): string {
    const dates = ret ? `${dep}/${ret}` : dep;
    const cabinSeg =
      cabin === 'FIRST'
        ? '/first'
        : cabin === 'BUSINESS'
          ? '/business'
          : cabin === 'PREMIUM_ECONOMY'
            ? '/premium'
            : '';
    return `https://www.kayak.com/flights/${origin}-${destination}/${dates}${cabinSeg}/${pax}adults?sort=bestflight_a`;
  }

  private momondoUrl(
    origin: string,
    destination: string,
    dep: string,
    ret: string | undefined,
    pax: number,
    cabin: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST',
  ): string {
    const dates = ret ? `${dep}-flexible-3days/${ret}-flexible-3days` : `${dep}-flexible-3days`;
    const cabinSeg =
      cabin === 'FIRST'
        ? '/first'
        : cabin === 'BUSINESS'
          ? '/business'
          : '';
    return `https://www.momondo.com/flight-search/${origin}-${destination}/${dates}${cabinSeg}/${pax}adults`;
  }

  private wegoUrl(
    origin: string,
    destination: string,
    dep: string,
    ret: string | undefined,
    pax: number,
    cabin: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST',
    currency: string,
  ): string {
    const depCompact = dep.replace(/-/g, '');
    const retSeg = ret ? `${ret.replace(/-/g, '')}/` : '';
    const cab =
      cabin === 'FIRST'
        ? 'first'
        : cabin === 'BUSINESS'
          ? 'business'
          : 'economy';
    return `https://www.wego.com/flights/searches/${origin.toLowerCase()}-${destination.toLowerCase()}-${depCompact}/${retSeg}${cab}/${pax}a?currencyCode=${encodeURIComponent(currency)}`;
  }

  private aviasalesUrl(
    origin: string,
    destination: string,
    dep: string,
    ret: string | undefined,
    pax: number,
    currency: string,
  ): string {
    const ddmmDep = `${dep.slice(8, 10)}${dep.slice(5, 7)}`;
    const ddmmRet = ret ? `${ret.slice(8, 10)}${ret.slice(5, 7)}` : '';
    return `https://www.aviasales.com/search/${origin}${ddmmDep}${destination}${ddmmRet}${pax}?currency=${encodeURIComponent(currency)}`;
  }

  async reprice(): Promise<NormalizedFlightOffer> {
    throw new Error(
      'Flight directory offers open on the selected portal directly.',
    );
  }

  async createBooking(): Promise<SupplierBookingResult> {
    throw new Error(
      'Flight directory offers open on the selected portal directly.',
    );
  }

  async getBookingByClientReference(
    _immutableClientReference: string,
    _signal: AbortSignal,
  ): Promise<SupplierBookingResult | null> {
    return null;
  }

  async getBookingStatus(
    _supplierReference: string,
    _signal: AbortSignal,
  ): Promise<SupplierBookingResult['status']> {
    return 'UNKNOWN';
  }

  async cancelBooking(
    _supplierReference: string,
    _immutableClientReference: string,
    _signal: AbortSignal,
  ): Promise<SupplierBookingResult> {
    throw new Error('Directory links cannot be cancelled via Casova.');
  }
}
