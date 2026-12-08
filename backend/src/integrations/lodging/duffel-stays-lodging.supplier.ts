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

interface DuffelStaysSearchResult {
  id: string;
  cheapest_rate_total_amount?: string;
  cheapest_rate_currency?: string;
  accommodation?: {
    id?: string;
    name?: string;
    rating?: number;
    review_score?: number;
    photos?: Array<{ url?: string }>;
    location?: {
      geographic_coordinates?: { latitude?: number; longitude?: number };
      address?: { line_one?: string; city_name?: string };
    };
  };
}

@Injectable()
export class DuffelStaysLodgingSupplier implements LodgingSupplierPort {
  readonly id = 'duffel_stays';
  private readonly logger = new Logger(DuffelStaysLodgingSupplier.name);
  private readonly baseUrl = 'https://api.duffel.com';

  constructor(
    private readonly config: ConfigService<BackendEnvironment, true>,
    @Optional() private readonly catalog?: CatalogService,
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
    command: LodgingSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedStayOffer[]> {
    if (!this.isEnabled()) return [];
    if (command.stayType === 'LONG_TERM') return [];
    const city =
      (await this.catalog?.resolveCityLocation(command.city, command.market)) ??
      GLOBAL_CITY_BY_SLUG[command.city.trim().toLowerCase()];
    if (!city) return [];

    const res = await fetch(`${this.baseUrl}/stays/search`, {
      method: 'POST',
      headers: this.headers(),
      signal,
      body: JSON.stringify({
        data: {
          rooms: 1,
          guests: Array.from({ length: command.guests }, () => ({
            type: 'adult',
          })),
          check_in_date: command.checkIn,
          check_out_date: command.checkOut,
          location: {
            radius: 10,
            geographic_coordinates: { latitude: city.lat, longitude: city.lon },
          },
        },
      }),
    });

    if (!res.ok) {
      this.logger.warn(`Duffel Stays HTTP ${res.status}`);
      throw new Error(`DUFFEL_STAYS_HTTP_${res.status}`);
    }

    const json = (await res.json()) as {
      data?: { results?: DuffelStaysSearchResult[] };
    };
    const now = new Date();
    return (json.data?.results ?? [])
      .filter((r) => Boolean(r.cheapest_rate_total_amount && r.accommodation?.name))
      .slice(0, 25)
      .map((r) => {
        const currency = (r.cheapest_rate_currency ?? command.currency).toUpperCase();
        const totalMinor = decimalToMinorUnits(r.cheapest_rate_total_amount!);
        const acc = r.accommodation!;
        return {
          supplier: this.id,
          supplierOfferId: r.id,
          sourceKind: 'LIVE_API',
          bookingMode: 'DIRECT_IN_APP',
          pricingAvailable: true,
          checkedAt: now.toISOString(),
          expiresAt: plusMinutesIso(now, 20),
          supplierBaseMinor: totalMinor,
          currency,
          mandatoryFeesMinor: 0n,
          propertyName: acc.name!,
          propertyType: 'HOTEL',
          area:
            acc.location?.address?.city_name ??
            ('name' in city ? city.name : city.nameEn),
          address: acc.location?.address?.line_one,
          lat: acc.location?.geographic_coordinates?.latitude,
          lon: acc.location?.geographic_coordinates?.longitude,
          rating: acc.review_score,
          stars: acc.rating,
          billsIncluded: true,
          photos: (acc.photos ?? [])
            .map((p) => p.url)
            .filter((u): u is string => Boolean(u))
            .slice(0, 5),
          cancellationTerms: { searchResultId: r.id },
          displaySnapshot: { sourceLabel: 'Duffel Stays' },
        };
      });
  }

  async reprice(
    supplierOfferId: string,
    signal: AbortSignal,
  ): Promise<NormalizedStayOffer> {
    const res = await fetch(
      `${this.baseUrl}/stays/search_results/${encodeURIComponent(supplierOfferId)}/actions/fetch_all_rates`,
      { method: 'POST', headers: this.headers(), signal },
    );
    if (!res.ok) throw new Error(`DUFFEL_STAYS_RATE_HTTP_${res.status}`);
    const json = (await res.json()) as {
      data?: {
        accommodation?: { name?: string };
        rooms?: Array<{
          rates?: Array<{
            id: string;
            total_amount: string;
            total_currency: string;
          }>;
        }>;
      };
    };
    const rate = json.data?.rooms?.[0]?.rates?.[0];
    if (!rate) throw new Error('DUFFEL_STAYS_NO_RATE');
    const now = new Date();
    return {
      supplier: this.id,
      supplierOfferId: rate.id,
      sourceKind: 'LIVE_API',
      bookingMode: 'DIRECT_IN_APP',
      pricingAvailable: true,
      checkedAt: now.toISOString(),
      expiresAt: plusMinutesIso(now, 15),
      supplierBaseMinor: decimalToMinorUnits(rate.total_amount),
      currency: rate.total_currency.toUpperCase(),
      mandatoryFeesMinor: 0n,
      propertyName: json.data?.accommodation?.name ?? 'Duffel Stay',
      cancellationTerms: { rateId: rate.id },
      displaySnapshot: { sourceLabel: 'Duffel Stays Live Rate' },
    };
  }

  async createBooking(
    command: LodgingBookingCommand,
    signal: AbortSignal,
  ): Promise<LodgingBookingResult> {
    const quoteRes = await fetch(`${this.baseUrl}/stays/quotes`, {
      method: 'POST',
      headers: this.headers(),
      signal,
      body: JSON.stringify({ data: { rate_id: command.supplierOfferId } }),
    });
    if (!quoteRes.ok) {
      return {
        supplierReference: command.immutableClientReference,
        status: 'REJECTED',
        documentIds: [],
      };
    }
    const quoteJson = (await quoteRes.json()) as { data?: { id?: string } };
    const quoteId = quoteJson.data?.id;
    if (!quoteId) {
      return {
        supplierReference: command.immutableClientReference,
        status: 'REJECTED',
        documentIds: [],
      };
    }

    const bookRes = await fetch(`${this.baseUrl}/stays/bookings`, {
      method: 'POST',
      headers: this.headers(),
      signal,
      body: JSON.stringify({
        data: {
          quote_id: quoteId,
          guests: [
            {
              given_name: command.leadGuest.givenName,
              family_name: command.leadGuest.familyName,
            },
          ],
          email: command.leadGuest.email ?? 'guest@casova.app',
          phone_number: '+442079460000',
        },
      }),
    });
    if (!bookRes.ok) {
      return {
        supplierReference: command.immutableClientReference,
        status: bookRes.status >= 500 ? 'UNKNOWN' : 'REJECTED',
        documentIds: [],
      };
    }
    const bookJson = (await bookRes.json()) as {
      data?: { id?: string; reference?: string };
    };
    return {
      supplierReference:
        bookJson.data?.reference ??
        bookJson.data?.id ??
        command.immutableClientReference,
      status: 'CONFIRMED',
      documentIds: [],
    };
  }

  getBookingByClientReference(): Promise<LodgingBookingResult | null> {
    return Promise.resolve(null);
  }

  async cancelBooking(
    supplierReference: string,
    _immutableClientReference: string,
    signal: AbortSignal,
  ): Promise<LodgingBookingResult> {
    const res = await fetch(
      `${this.baseUrl}/stays/bookings/${encodeURIComponent(supplierReference)}/actions/cancel`,
      { method: 'POST', headers: this.headers(), signal },
    );
    return {
      supplierReference,
      status: res.ok ? 'CONFIRMED' : 'UNKNOWN',
      documentIds: [],
    };
  }
}
