import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BackendEnvironment } from '../../config/environment.js';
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

interface DuffelOfferResponse {
  data?: DuffelOffer | DuffelOffer[];
}

interface DuffelOffer {
  id: string;
  expires_at?: string;
  created_at?: string;
  total_amount: string;
  base_amount?: string;
  tax_amount?: string;
  total_currency: string;
  owner?: { name?: string; iata_code?: string };
  conditions?: {
    refund_before_departure?: { allowed?: boolean };
    change_before_departure?: { allowed?: boolean };
  };
  slices?: Array<{
    duration?: string;
    segments?: Array<{
      origin?: { iata_code?: string };
      destination?: { iata_code?: string };
      marketing_carrier?: { iata_code?: string; name?: string };
      marketing_carrier_flight_number?: string;
      departing_at?: string;
      arriving_at?: string;
      duration?: string;
      passengers?: Array<{
        cabin_class?: string;
        baggages?: Array<{ type?: string; quantity?: number }>;
      }>;
    }>;
  }>;
  passengers?: Array<{ id?: string; type?: string }>;
}

@Injectable()
export class DuffelFlightSupplier implements FlightSupplierPort {
  readonly id = 'duffel_flights';
  private readonly logger = new Logger(DuffelFlightSupplier.name);
  private readonly baseUrl = 'https://api.duffel.com';

  constructor(
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  isEnabled(): boolean {
    return Boolean(this.config.get('DUFFEL_API_TOKEN', { infer: true }));
  }

  private headers(): Record<string, string> {
    const token = this.config.get('DUFFEL_API_TOKEN', { infer: true });
    if (!token) throw new Error('DUFFEL_API_TOKEN is not configured.');
    return {
      Authorization: `Bearer ${token}`,
      'Duffel-Version': 'v2',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  async search(
    command: FlightSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedFlightOffer[]> {
    if (!this.isEnabled()) return [];

    const slices = [
      {
        origin: command.origin,
        destination: command.destination,
        departure_date: command.departureDate,
      },
      ...(command.returnDate
        ? [
            {
              origin: command.destination,
              destination: command.origin,
              departure_date: command.returnDate,
            },
          ]
        : []),
    ];

    const passengers = Array.from({ length: command.travellers }, () => ({
      type: 'adult',
    }));

    const response = await fetch(
      `${this.baseUrl}/air/offer_requests?return_offers=true&supplier_timeout=8000`,
      {
        method: 'POST',
        headers: this.headers(),
        signal,
        body: JSON.stringify({
          data: {
            slices,
            passengers,
            cabin_class: (command.cabinClass ?? 'ECONOMY').toLowerCase(),
            ...(command.maxStops !== undefined
              ? { max_connections: command.maxStops }
              : {}),
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      this.logger.warn(
        `Duffel search failed (${response.status}): ${errorText.slice(0, 200)}`,
      );
      throw new Error(`DUFFEL_HTTP_${response.status}`);
    }

    const body = (await response.json()) as {
      data?: { offers?: DuffelOffer[] };
    };
    const offers = body.data?.offers ?? [];
    return offers.slice(0, 35).map((offer) => this.normalizeOffer(offer));
  }

  async reprice(
    supplierOfferId: string,
    signal: AbortSignal,
  ): Promise<NormalizedFlightOffer> {
    const response = await fetch(
      `${this.baseUrl}/air/offers/${encodeURIComponent(supplierOfferId)}`,
      {
        method: 'GET',
        headers: this.headers(),
        signal,
      },
    );
    if (!response.ok) {
      throw new Error(`DUFFEL_REPRICE_HTTP_${response.status}`);
    }
    const json = (await response.json()) as DuffelOfferResponse;
    const offer = Array.isArray(json.data) ? json.data[0] : json.data;
    if (!offer) throw new Error('DUFFEL_OFFER_MISSING');
    return this.normalizeOffer(offer);
  }

  async createBooking(
    command: FlightBookingCommand,
    signal: AbortSignal,
  ): Promise<SupplierBookingResult> {
    const offerResponse = await fetch(
      `${this.baseUrl}/air/offers/${encodeURIComponent(command.supplierOfferId)}`,
      { method: 'GET', headers: this.headers(), signal },
    );
    if (!offerResponse.ok) {
      throw new Error(`DUFFEL_OFFER_FETCH_${offerResponse.status}`);
    }
    const offerJson = (await offerResponse.json()) as { data?: DuffelOffer };
    const offer = offerJson.data;
    if (!offer) throw new Error('DUFFEL_OFFER_NOT_FOUND');

    const passengerIds = offer.passengers ?? [];
    const passengers = command.travellers.map((t, index) => ({
      id: passengerIds[index]?.id ?? `pas_${index}`,
      given_name: t.givenName,
      family_name: t.familyName,
      born_on: t.dateOfBirth,
      gender: 'm',
      title: 'mr',
      email: t.email ?? 'traveler@casova.app',
      phone_number: t.phoneNumber ?? '+442079460000',
    }));

    const amount = offer.total_amount;
    const currency = offer.total_currency;

    const orderRes = await fetch(`${this.baseUrl}/air/orders`, {
      method: 'POST',
      headers: this.headers(),
      signal,
      body: JSON.stringify({
        data: {
          type: 'instant',
          selected_offers: [command.supplierOfferId],
          passengers,
          payments: [
            {
              type: 'balance',
              amount,
              currency,
            },
          ],
          metadata: {
            client_reference: command.immutableClientReference,
          },
        },
      }),
    });

    if (!orderRes.ok) {
      const text = await orderRes.text().catch(() => '');
      this.logger.warn(`Duffel createBooking error (${orderRes.status}): ${text.slice(0, 200)}`);
      return {
        supplierReference: command.immutableClientReference,
        status: orderRes.status >= 500 ? 'UNKNOWN' : 'REJECTED',
        ticketStatus: 'FAILED',
        documentIds: [],
      };
    }

    const orderJson = (await orderRes.json()) as {
      data?: {
        id?: string;
        booking_reference?: string;
        documents?: Array<{ unique_identifier?: string }>;
      };
    };
    const docs = (orderJson.data?.documents ?? [])
      .map((d) => d.unique_identifier)
      .filter((v): v is string => Boolean(v));

    return {
      supplierReference:
        orderJson.data?.booking_reference ?? orderJson.data?.id ?? command.immutableClientReference,
      status: 'CONFIRMED',
      ticketStatus: docs.length > 0 ? 'ISSUED' : 'PENDING',
      documentIds: docs,
    };
  }

  async getBookingByClientReference(
    immutableClientReference: string,
    signal: AbortSignal,
  ): Promise<SupplierBookingResult | null> {
    const res = await fetch(
      `${this.baseUrl}/air/orders?limit=10`,
      { method: 'GET', headers: this.headers(), signal },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as {
      data?: Array<{
        id: string;
        booking_reference?: string;
        metadata?: Record<string, string>;
        documents?: Array<{ unique_identifier?: string }>;
      }>;
    };
    const found = (body.data ?? []).find(
      (order) => order.metadata?.client_reference === immutableClientReference,
    );
    if (!found) return null;
    const docs = (found.documents ?? [])
      .map((d) => d.unique_identifier)
      .filter((v): v is string => Boolean(v));
    return {
      supplierReference: found.booking_reference ?? found.id,
      status: 'CONFIRMED',
      ticketStatus: docs.length > 0 ? 'ISSUED' : 'PENDING',
      documentIds: docs,
    };
  }

  async getBookingStatus(
    supplierReference: string,
    signal: AbortSignal,
  ): Promise<SupplierBookingResult['status']> {
    const res = await fetch(
      `${this.baseUrl}/air/orders/${encodeURIComponent(supplierReference)}`,
      { method: 'GET', headers: this.headers(), signal },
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
    const createCancel = await fetch(`${this.baseUrl}/air/order_cancellations`, {
      method: 'POST',
      headers: this.headers(),
      signal,
      body: JSON.stringify({ data: { order_id: supplierReference } }),
    });
    if (!createCancel.ok) {
      return {
        supplierReference,
        status: 'UNKNOWN',
        ticketStatus: 'PENDING',
        documentIds: [],
      };
    }
    const cancelJson = (await createCancel.json()) as { data?: { id?: string } };
    const cancelId = cancelJson.data?.id;
    if (!cancelId) {
      return {
        supplierReference,
        status: 'PROCESSING',
        ticketStatus: 'PENDING',
        documentIds: [],
      };
    }
    const confirmRes = await fetch(
      `${this.baseUrl}/air/order_cancellations/${encodeURIComponent(cancelId)}/actions/confirm`,
      { method: 'POST', headers: this.headers(), signal },
    );
    return {
      supplierReference,
      status: confirmRes.ok ? 'CONFIRMED' : 'UNKNOWN',
      ticketStatus: 'FAILED',
      documentIds: [],
    };
  }

  private normalizeOffer(offer: DuffelOffer): NormalizedFlightOffer {
    const checkedAt = new Date();
    const totalMinor = decimalToMinorUnits(offer.total_amount);
    const baseMinor = offer.base_amount
      ? decimalToMinorUnits(offer.base_amount)
      : totalMinor;
    const mandatoryMinor =
      totalMinor >= baseMinor ? totalMinor - baseMinor : 0n;

    const segments: FlightSegment[] = [];
    let totalMinutes = 0;
    let totalStops = 0;
    let cabinClass: NormalizedFlightOffer['cabinClass'] = 'ECONOMY';
    let checkedBags = 0;
    let carryOnBags = 0;

    for (const slice of offer.slices ?? []) {
      const sliceDuration = parseIsoDurationMinutes(slice.duration);
      if (sliceDuration) totalMinutes += sliceDuration;
      const sliceSegs = slice.segments ?? [];
      if (sliceSegs.length > 1) totalStops += sliceSegs.length - 1;
      for (const seg of sliceSegs) {
        segments.push({
          origin: seg.origin?.iata_code ?? '',
          destination: seg.destination?.iata_code ?? '',
          marketingCarrier:
            seg.marketing_carrier?.name ??
            seg.marketing_carrier?.iata_code ??
            offer.owner?.name ??
            'Airline',
          flightNumber: `${seg.marketing_carrier?.iata_code ?? ''}${seg.marketing_carrier_flight_number ?? ''}`,
          departureAt: seg.departing_at ?? '',
          arrivalAt: seg.arriving_at ?? '',
          durationMinutes: parseIsoDurationMinutes(seg.duration),
        });
        const pax = seg.passengers?.[0];
        if (pax?.cabin_class) {
          const upper = pax.cabin_class.toUpperCase();
          if (
            upper === 'PREMIUM_ECONOMY' ||
            upper === 'BUSINESS' ||
            upper === 'FIRST'
          ) {
            cabinClass = upper;
          }
        }
        for (const bag of pax?.baggages ?? []) {
          if (bag.type === 'checked') checkedBags = Math.max(checkedBags, bag.quantity ?? 0);
          if (bag.type === 'carry_on') carryOnBags = Math.max(carryOnBags, bag.quantity ?? 0);
        }
      }
    }

    const cancellable = Boolean(
      offer.conditions?.refund_before_departure?.allowed,
    );
    const baggageIncluded = checkedBags > 0;
    const baggageSummary = [
      carryOnBags > 0 ? `${carryOnBags} cabin bag` : null,
      checkedBags > 0 ? `${checkedBags} checked bag` : 'No checked bag included',
    ]
      .filter(Boolean)
      .join(' · ');

    return {
      supplier: this.id,
      supplierOfferId: offer.id,
      sourceKind: 'LIVE_API',
      bookingMode: 'DIRECT_IN_APP',
      checkedAt: checkedAt.toISOString(),
      expiresAt: offer.expires_at ?? plusMinutesIso(checkedAt, 20),
      price: { amountMinor: baseMinor, currency: offer.total_currency },
      mandatoryFees: {
        amountMinor: mandatoryMinor,
        currency: offer.total_currency,
      },
      cabinClass,
      segments,
      durationMinutes: totalMinutes > 0 ? totalMinutes : undefined,
      stops: totalStops,
      baggageIncluded,
      cancellable,
      baggageSummary,
      termsSnapshot: {
        refundable: cancellable,
        changeable: Boolean(offer.conditions?.change_before_departure?.allowed),
        carrier: offer.owner?.name ?? null,
      },
      displaySnapshot: {
        airline: offer.owner?.name ?? segments[0]?.marketingCarrier ?? 'Airline',
        airlineCode: offer.owner?.iata_code ?? null,
      },
    };
  }
}
