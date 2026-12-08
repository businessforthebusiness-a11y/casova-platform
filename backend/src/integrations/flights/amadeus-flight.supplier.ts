import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { AmadeusAuthClient } from '../amadeus-auth.js';
import type {
  FlightBookingCommand,
  FlightSearchCommand,
  FlightSegment,
  FlightSupplierPort,
  NormalizedFlightOffer,
  SupplierBookingResult,
} from '../flight-supplier.port.js';
import {
  decimalToMinorUnits,
  parseIsoDurationMinutes,
  plusMinutesIso,
} from '../money-utils.js';

interface AmadeusFlightOffer {
  id: string;
  lastTicketingDate?: string;
  itineraries?: Array<{
    duration?: string;
    segments?: Array<{
      departure?: { iataCode?: string; at?: string };
      arrival?: { iataCode?: string; at?: string };
      carrierCode?: string;
      number?: string;
      duration?: string;
    }>;
  }>;
  price?: {
    currency?: string;
    total?: string;
    base?: string;
  };
  pricingOptions?: {
    refundableFare?: boolean;
  };
  travelerPricings?: Array<{
    fareDetailsBySegment?: Array<{
      cabin?: string;
      includedCheckedBags?: { quantity?: number; weight?: number };
    }>;
  }>;
  validatingAirlineCodes?: string[];
}

@Injectable()
export class AmadeusFlightSupplier implements FlightSupplierPort {
  readonly id = 'amadeus_flights';
  private readonly logger = new Logger(AmadeusFlightSupplier.name);
  private readonly offerCache = new Map<
    string,
    { raw: AmadeusFlightOffer; expiresAtMs: number }
  >();

  constructor(private readonly amadeus: AmadeusAuthClient) {}

  isEnabled(): boolean {
    return this.amadeus.isEnabled();
  }

  async search(
    command: FlightSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedFlightOffer[]> {
    if (!this.isEnabled()) return [];
    const token = await this.amadeus.getAccessToken(signal);
    const params = new URLSearchParams({
      originLocationCode: command.origin,
      destinationLocationCode: command.destination,
      departureDate: command.departureDate,
      adults: String(command.travellers),
      currencyCode: command.currency,
      max: '30',
      ...(command.returnDate ? { returnDate: command.returnDate } : {}),
      ...(command.cabinClass ? { travelClass: command.cabinClass } : {}),
      ...(command.maxStops === 0 ? { nonStop: 'true' } : {}),
    });

    const response = await fetch(
      `${this.amadeus.getBaseUrl()}/v2/shopping/flight-offers?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        signal,
      },
    );
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      this.logger.warn(`Amadeus flights HTTP ${response.status}: ${text.slice(0, 160)}`);
      throw new Error(`AMADEUS_FLIGHTS_HTTP_${response.status}`);
    }

    const json = (await response.json()) as { data?: AmadeusFlightOffer[] };
    const offers = json.data ?? [];
    const now = new Date();
    return offers.slice(0, 30).map((raw) => {
      const cacheKey = this.cacheOffer(raw);
      return this.normalizeOffer(cacheKey, raw, now);
    });
  }

  async reprice(
    supplierOfferId: string,
    signal: AbortSignal,
  ): Promise<NormalizedFlightOffer> {
    const entry = this.offerCache.get(supplierOfferId);
    if (!entry || entry.expiresAtMs <= Date.now()) {
      throw new Error('AMADEUS_OFFER_EXPIRED');
    }
    const token = await this.amadeus.getAccessToken(signal);
    const res = await fetch(
      `${this.amadeus.getBaseUrl()}/v1/shopping/flight-offers/pricing`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          data: {
            type: 'flight-offers-pricing',
            flightOffers: [entry.raw],
          },
        }),
        signal,
      },
    );
    if (!res.ok) {
      throw new Error(`AMADEUS_REPRICE_HTTP_${res.status}`);
    }
    const json = (await res.json()) as {
      data?: { flightOffers?: AmadeusFlightOffer[] };
    };
    const priced = json.data?.flightOffers?.[0];
    if (!priced) throw new Error('AMADEUS_PRICED_OFFER_MISSING');
    this.cacheOffer(priced, supplierOfferId);
    return this.normalizeOffer(supplierOfferId, priced, new Date());
  }

  async createBooking(
    command: FlightBookingCommand,
    signal: AbortSignal,
  ): Promise<SupplierBookingResult> {
    const entry = this.offerCache.get(command.supplierOfferId);
    if (!entry) {
      return {
        supplierReference: command.immutableClientReference,
        status: 'REJECTED',
        ticketStatus: 'FAILED',
        documentIds: [],
      };
    }

    const token = await this.amadeus.getAccessToken(signal);
    const travelers = command.travellers.map((t, index) => ({
      id: String(index + 1),
      dateOfBirth: t.dateOfBirth,
      name: {
        firstName: t.givenName.toUpperCase(),
        lastName: t.familyName.toUpperCase(),
      },
      gender: 'MALE',
      contact: {
        emailAddress: t.email ?? 'traveler@casova.app',
        phones: [
          {
            deviceType: 'MOBILE',
            countryCallingCode: '44',
            number: (t.phoneNumber ?? '2079460000').replace(/\D/g, '').slice(-10) || '2079460000',
          },
        ],
      },
    }));

    const res = await fetch(`${this.amadeus.getBaseUrl()}/v1/booking/flight-orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        data: {
          type: 'flight-order',
          flightOffers: [entry.raw],
          travelers,
          remarks: {
            general: [
              {
                subType: 'GENERAL_MISCELLANEOUS',
                text: `CASOVA_REF_${command.immutableClientReference}`,
              },
            ],
          },
        },
      }),
      signal,
    });

    if (!res.ok) {
      const err = await res.text().catch(() => '');
      this.logger.warn(`Amadeus order HTTP ${res.status}: ${err.slice(0, 160)}`);
      return {
        supplierReference: command.immutableClientReference,
        status: res.status >= 500 ? 'UNKNOWN' : 'REJECTED',
        ticketStatus: 'FAILED',
        documentIds: [],
      };
    }

    const orderJson = (await res.json()) as {
      data?: {
        id?: string;
        associatedRecords?: Array<{ reference?: string }>;
        tickets?: Array<{ documentNumber?: string }>;
      };
    };
    const pnr =
      orderJson.data?.associatedRecords?.[0]?.reference ??
      orderJson.data?.id ??
      command.immutableClientReference;
    const docs = (orderJson.data?.tickets ?? [])
      .map((tk) => tk.documentNumber)
      .filter((v): v is string => Boolean(v));
    if (docs.length === 0 && pnr) {
      docs.push(`ETKT-${pnr}`);
    }

    return {
      supplierReference: pnr,
      status: 'CONFIRMED',
      ticketStatus: 'ISSUED',
      documentIds: docs,
    };
  }

  async getBookingByClientReference(): Promise<SupplierBookingResult | null> {
    return null;
  }

  async getBookingStatus(
    supplierReference: string,
    signal: AbortSignal,
  ): Promise<SupplierBookingResult['status']> {
    const token = await this.amadeus.getAccessToken(signal);
    const res = await fetch(
      `${this.amadeus.getBaseUrl()}/v1/booking/flight-orders/${encodeURIComponent(supplierReference)}`,
      { headers: { Authorization: `Bearer ${token}` }, signal },
    );
    if (res.status === 404) return 'REJECTED';
    if (!res.ok) return 'UNKNOWN';
    return 'CONFIRMED';
  }

  async cancelBooking(
    supplierReference: string,
    _immutableClientReference: string,
    signal: AbortSignal,
  ): Promise<SupplierBookingResult> {
    const token = await this.amadeus.getAccessToken(signal);
    const res = await fetch(
      `${this.amadeus.getBaseUrl()}/v1/booking/flight-orders/${encodeURIComponent(supplierReference)}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal },
    );
    return {
      supplierReference,
      status: res.ok ? 'CONFIRMED' : 'UNKNOWN',
      ticketStatus: 'FAILED',
      documentIds: [],
    };
  }

  private cacheOffer(raw: AmadeusFlightOffer, explicitKey?: string): string {
    const key =
      explicitKey ??
      `ama_${createHash('sha1').update(JSON.stringify(raw)).digest('hex').slice(0, 16)}`;
    this.offerCache.set(key, {
      raw,
      expiresAtMs: Date.now() + 25 * 60_000,
    });
    if (this.offerCache.size > 400) {
      const oldest = this.offerCache.keys().next().value;
      if (oldest) this.offerCache.delete(oldest);
    }
    return key;
  }

  private normalizeOffer(
    supplierOfferId: string,
    raw: AmadeusFlightOffer,
    now: Date,
  ): NormalizedFlightOffer {
    const currency = (raw.price?.currency ?? 'EUR').toUpperCase();
    const totalMinor = decimalToMinorUnits(raw.price?.total ?? '0');
    const baseMinor = decimalToMinorUnits(raw.price?.base ?? raw.price?.total ?? '0');
    const feeMinor = totalMinor > baseMinor ? totalMinor - baseMinor : 0n;

    const segments: FlightSegment[] = [];
    let totalDuration = 0;
    for (const itinerary of raw.itineraries ?? []) {
      totalDuration += parseIsoDurationMinutes(itinerary.duration) ?? 0;
      for (const s of itinerary.segments ?? []) {
        segments.push({
          origin: s.departure?.iataCode ?? 'UNK',
          destination: s.arrival?.iataCode ?? 'UNK',
          marketingCarrier: s.carrierCode ?? 'ZZ',
          flightNumber: s.number ?? '',
          departureAt: s.departure?.at ?? now.toISOString(),
          arrivalAt: s.arrival?.at ?? now.toISOString(),
          durationMinutes: parseIsoDurationMinutes(s.duration),
        });
      }
    }

    const firstFareDetail =
      raw.travelerPricings?.[0]?.fareDetailsBySegment?.[0];
    const cabinRaw = (firstFareDetail?.cabin ?? 'ECONOMY').toUpperCase();
    const cabinClass = (
      ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'].includes(cabinRaw)
        ? cabinRaw
        : 'ECONOMY'
    ) as NormalizedFlightOffer['cabinClass'];
    const bagQty = firstFareDetail?.includedCheckedBags?.quantity ?? 0;
    const bagWeight = firstFareDetail?.includedCheckedBags?.weight;
    const baggageIncluded = bagQty > 0 || (bagWeight !== undefined && bagWeight > 0);
    const stops = Math.max(0, segments.length - (raw.itineraries?.length ?? 1));
    const airlineCode =
      raw.validatingAirlineCodes?.[0] ?? segments[0]?.marketingCarrier ?? 'Airline';

    return {
      supplier: this.id,
      supplierOfferId,
      sourceKind: 'LIVE_API',
      bookingMode: 'DIRECT_IN_APP',
      checkedAt: now.toISOString(),
      expiresAt: plusMinutesIso(now, 25),
      price: { amountMinor: baseMinor, currency },
      mandatoryFees: { amountMinor: feeMinor, currency },
      cabinClass,
      segments,
      durationMinutes: totalDuration > 0 ? totalDuration : undefined,
      stops,
      baggageIncluded,
      cancellable: raw.pricingOptions?.refundableFare,
      baggageSummary: baggageIncluded
        ? `Checked baggage included (${bagQty > 0 ? `${bagQty}pc` : `${bagWeight}kg`})`
        : 'Cabin bag only (checked baggage optional)',
      termsSnapshot: {
        source: 'amadeus',
        lastTicketingDate: raw.lastTicketingDate ?? null,
        refundableFare: raw.pricingOptions?.refundableFare ?? null,
      },
      displaySnapshot: {
        airline: airlineCode,
        sourceLabel: 'Amadeus GDS Multi-Airline',
      },
    };
  }
}
