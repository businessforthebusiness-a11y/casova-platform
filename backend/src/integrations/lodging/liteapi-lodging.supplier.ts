import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CatalogService } from '../../catalog/catalog.service.js';
import type { BackendEnvironment } from '../../config/environment.js';
import { GLOBAL_CITY_BY_SLUG } from '../../catalog/market-catalog.js';
import type {
  LodgingBookingCommand,
  LodgingBookingResult,
  LodgingSearchCommand,
  LodgingSupplierPort,
  NormalizedStayOffer,
} from '../lodging-supplier.port.js';
import { decimalToMinorUnits, plusMinutesIso } from '../money-utils.js';

interface LiteApiHotelRateItem {
  hotelId: string;
  roomTypes?: Array<{
    offerId?: string;
    rates?: Array<{
      name?: string;
      boardName?: string;
      retailRate?: {
        total?: Array<{ amount: number; currency: string }>;
        taxesAndFees?: Array<{ included?: boolean; amount?: number }>;
      };
      cancellationPolicies?: {
        refundableTag?: string;
        cancelPolicyInfos?: Array<{ cancelTime?: string }>;
      };
    }>;
  }>;
}

interface LiteApiHotelMeta {
  id: string;
  name?: string;
  address?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  rating?: number;
  stars?: number;
  main_photo?: string;
}

@Injectable()
export class LiteApiLodgingSupplier implements LodgingSupplierPort {
  readonly id = 'liteapi_hotels';
  private readonly logger = new Logger(LiteApiLodgingSupplier.name);
  private readonly baseUrl = 'https://api.liteapi.travel/v3.0';

  constructor(
    private readonly config: ConfigService<BackendEnvironment, true>,
    @Optional() private readonly catalog?: CatalogService,
  ) {}

  isEnabled(): boolean {
    return Boolean(this.config.get('LITEAPI_API_KEY', { infer: true }));
  }

  private headers(): Record<string, string> {
    const key = this.config.get('LITEAPI_API_KEY', { infer: true });
    if (!key) throw new Error('LITEAPI_API_KEY is not configured.');
    return {
      'X-API-Key': key,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  async search(
    command: LodgingSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedStayOffer[]> {
    if (!this.isEnabled()) return [];
    if (command.stayType === 'LONG_TERM') return [];
    const resolved = this.catalog
      ? await this.catalog.resolveCityLocation(command.city, command.market)
      : null;
    const fallback = GLOBAL_CITY_BY_SLUG[command.city.trim().toLowerCase()];
    const cityName = resolved?.name ?? fallback?.nameEn ?? command.city.trim();
    const countryCode =
      resolved?.countryCode ??
      fallback?.market ??
      (command.market !== 'WW' ? command.market : 'IT');
    if (!cityName) return [];

    const response = await fetch(`${this.baseUrl}/hotels/rates`, {
      method: 'POST',
      headers: this.headers(),
      signal,
      body: JSON.stringify({
        countryCode,
        cityName,
        checkin: command.checkIn,
        checkout: command.checkOut,
        currency: command.currency,
        guestNationality: countryCode,
        occupancies: [{ adults: command.guests }],
        limit: 25,
      }),
    });

    if (!response.ok) {
      this.logger.warn(`LiteAPI rates HTTP ${response.status}`);
      throw new Error(`LITEAPI_HTTP_${response.status}`);
    }

    const json = (await response.json()) as {
      data?: LiteApiHotelRateItem[];
      hotels?: LiteApiHotelMeta[];
    };
    const metaById = new Map<string, LiteApiHotelMeta>(
      (json.hotels ?? []).map((h) => [h.id, h]),
    );
    const now = new Date();
    const offers: NormalizedStayOffer[] = [];

    for (const item of json.data ?? []) {
      const meta = metaById.get(item.hotelId);
      const roomType = item.roomTypes?.[0];
      const rate = roomType?.rates?.[0];
      const totalEntry = rate?.retailRate?.total?.[0];
      if (!roomType?.offerId || !totalEntry) continue;

      const totalMinor = decimalToMinorUnits(totalEntry.amount);
      const taxMinor = (rate.retailRate?.taxesAndFees ?? [])
        .filter((t) => t.included === false && typeof t.amount === 'number')
        .reduce((acc, t) => acc + decimalToMinorUnits(t.amount!), 0n);
      const refundable =
        rate.cancellationPolicies?.refundableTag === 'RFN' ||
        Boolean(rate.cancellationPolicies?.cancelPolicyInfos?.length);

      offers.push({
        supplier: this.id,
        supplierOfferId: roomType.offerId,
        sourceKind: 'LIVE_API',
        bookingMode: 'DIRECT_IN_APP',
        pricingAvailable: true,
        checkedAt: now.toISOString(),
        expiresAt: plusMinutesIso(now, 25),
        supplierBaseMinor: totalMinor,
        currency: totalEntry.currency.toUpperCase(),
        mandatoryFeesMinor: taxMinor,
        propertyName: meta?.name ?? `Hotel ${item.hotelId}`,
        propertyType: 'HOTEL',
        area: meta?.city ?? cityName,
        address: meta?.address,
        lat: meta?.latitude,
        lon: meta?.longitude,
        rating: meta?.rating,
        stars: meta?.stars,
        billsIncluded: true,
        cancellable: refundable,
        cancellationPolicy: refundable
          ? 'Free cancellation available before deadline'
          : 'Non-refundable rate',
        roomDescription: [rate.name, rate.boardName].filter(Boolean).join(' · '),
        photos: meta?.main_photo ? [meta.main_photo] : undefined,
        cancellationTerms: {
          refundableTag: rate.cancellationPolicies?.refundableTag ?? null,
          hotelId: item.hotelId,
        },
        displaySnapshot: {
          sourceLabel: 'LiteAPI Live Hotel Network',
        },
      });
    }

    return offers;
  }

  async reprice(
    supplierOfferId: string,
    signal: AbortSignal,
  ): Promise<NormalizedStayOffer> {
    const res = await fetch(`${this.baseUrl}/rates/prebook`, {
      method: 'POST',
      headers: this.headers(),
      signal,
      body: JSON.stringify({ offerId: supplierOfferId, usePaymentSdk: false }),
    });
    if (!res.ok) throw new Error(`LITEAPI_PREBOOK_HTTP_${res.status}`);
    const json = (await res.json()) as {
      data?: {
        prebookId?: string;
        price?: number;
        currency?: string;
        hotelId?: string;
      };
    };
    const now = new Date();
    const totalMinor = decimalToMinorUnits(json.data?.price ?? 0);
    return {
      supplier: this.id,
      supplierOfferId: json.data?.prebookId ?? supplierOfferId,
      sourceKind: 'LIVE_API',
      bookingMode: 'DIRECT_IN_APP',
      pricingAvailable: true,
      checkedAt: now.toISOString(),
      expiresAt: plusMinutesIso(now, 15),
      supplierBaseMinor: totalMinor,
      currency: (json.data?.currency ?? 'EUR').toUpperCase(),
      mandatoryFeesMinor: 0n,
      propertyName: `Hotel ${json.data?.hotelId ?? supplierOfferId}`,
      cancellationTerms: { prebookId: json.data?.prebookId ?? null },
      displaySnapshot: { sourceLabel: 'LiteAPI Prebook' },
    };
  }

  async createBooking(
    command: LodgingBookingCommand,
    signal: AbortSignal,
  ): Promise<LodgingBookingResult> {
    const res = await fetch(`${this.baseUrl}/rates/book`, {
      method: 'POST',
      headers: this.headers(),
      signal,
      body: JSON.stringify({
        prebookId: command.supplierOfferId,
        clientReference: command.immutableClientReference,
        holder: {
          firstName: command.leadGuest.givenName,
          lastName: command.leadGuest.familyName,
          email: command.leadGuest.email ?? 'guest@casova.app',
        },
        payment: { method: 'WALLET' },
      }),
    });
    if (!res.ok) {
      return {
        supplierReference: command.immutableClientReference,
        status: res.status >= 500 ? 'UNKNOWN' : 'REJECTED',
        documentIds: [],
      };
    }
    const json = (await res.json()) as {
      data?: { bookingId?: string; hotelConfirmationCode?: string };
    };
    const ref = json.data?.bookingId ?? command.immutableClientReference;
    return {
      supplierReference: ref,
      status: 'CONFIRMED',
      documentIds: json.data?.hotelConfirmationCode
        ? [json.data.hotelConfirmationCode]
        : [],
    };
  }

  async getBookingByClientReference(
    immutableClientReference: string,
    signal: AbortSignal,
  ): Promise<LodgingBookingResult | null> {
    const res = await fetch(
      `${this.baseUrl}/bookings/${encodeURIComponent(immutableClientReference)}`,
      { headers: this.headers(), signal },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: { bookingId?: string; status?: string } };
    return {
      supplierReference: json.data?.bookingId ?? immutableClientReference,
      status: json.data?.status === 'CONFIRMED' ? 'CONFIRMED' : 'PROCESSING',
      documentIds: [],
    };
  }

  async cancelBooking(
    supplierReference: string,
    _immutableClientReference: string,
    signal: AbortSignal,
  ): Promise<LodgingBookingResult> {
    const res = await fetch(
      `${this.baseUrl}/bookings/${encodeURIComponent(supplierReference)}`,
      { method: 'PUT', headers: this.headers(), signal },
    );
    return {
      supplierReference,
      status: res.ok ? 'CONFIRMED' : 'UNKNOWN',
      documentIds: [],
    };
  }
}
