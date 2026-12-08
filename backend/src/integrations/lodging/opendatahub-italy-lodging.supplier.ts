import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BackendEnvironment } from '../../config/environment.js';
import { GLOBAL_CITY_BY_SLUG, haversineKm } from '../../catalog/market-catalog.js';
import type {
  LodgingBookingCommand,
  LodgingBookingResult,
  LodgingSearchCommand,
  LodgingSupplierPort,
  NormalizedStayOffer,
} from '../lodging-supplier.port.js';
import { plusMinutesIso } from '../money-utils.js';

interface OpenDataHubItem {
  Id: string;
  Shortname?: string;
  AccoTypeId?: string;
  Latitude?: number;
  Longitude?: number;
  HotelCategoryId?: string;
  AccoDetail?: Record<
    string,
    {
      City?: string;
      Email?: string;
      Phone?: string;
      Street?: string;
      Website?: string;
      CountryCode?: string;
      Shortdesc?: string;
    }
  >;
}

@Injectable()
export class OpenDataHubItalyLodgingSupplier implements LodgingSupplierPort {
  readonly id = 'opendatahub_italy';
  private readonly logger = new Logger(OpenDataHubItalyLodgingSupplier.name);

  constructor(
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  isEnabled(): boolean {
    return this.config.get('ENABLE_OPEN_DATA_SOURCES', { infer: true });
  }

  async search(
    command: LodgingSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedStayOffer[]> {
    if (!this.isEnabled() || command.market !== 'IT') return [];
    const city = GLOBAL_CITY_BY_SLUG[command.city.trim().toLowerCase()];
    if (!city) return [];

    // OpenDataHub covers South Tyrol / Northern Italy (e.g. Bolzano).
    if (!['bolzano', 'padua', 'milan'].includes(city.slug)) return [];

    const url = `https://tourism.api.opendatahub.com/v1/Accommodation?pagenumber=1&pagesize=20&active=true&latitude=${city.lat}&longitude=${city.lon}&radius=25000`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) {
      this.logger.warn(`OpenDataHub IT HTTP ${res.status}`);
      throw new Error(`OPENDATAHUB_HTTP_${res.status}`);
    }

    const json = (await res.json()) as { Items?: OpenDataHubItem[] };
    const now = new Date();
    const offers: NormalizedStayOffer[] = [];

    for (const item of json.Items ?? []) {
      const detail = item.AccoDetail?.en ?? item.AccoDetail?.it ?? item.AccoDetail?.de;
      if (detail?.CountryCode && detail.CountryCode !== 'IT') continue;
      const dist =
        item.Latitude !== undefined && item.Longitude !== undefined
          ? haversineKm(item.Latitude, item.Longitude, city.lat, city.lon)
          : undefined;
      offers.push({
        supplier: this.id,
        supplierOfferId: `odh_${item.Id}`,
        sourceKind: 'OPEN_DIRECTORY',
        bookingMode: 'DIRECTORY_INFO',
        pricingAvailable: false,
        externalUrl: detail?.Website ?? undefined,
        checkedAt: now.toISOString(),
        expiresAt: plusMinutesIso(now, 180),
        supplierBaseMinor: 0n,
        currency: 'EUR',
        mandatoryFeesMinor: 0n,
        propertyName: item.Shortname ?? detail?.City ?? 'Italian Accommodation',
        propertyType: item.AccoTypeId?.toUpperCase() ?? 'APARTMENT',
        area: detail?.City ?? city.nameEn,
        address: detail?.Street ?? undefined,
        lat: item.Latitude,
        lon: item.Longitude,
        distanceToCenterKm: dist,
        roomDescription: detail?.Shortdesc ?? item.AccoTypeId,
        contactEmail: detail?.Email ?? undefined,
        contactPhone: detail?.Phone ?? undefined,
        cancellationTerms: { website: detail?.Website ?? null },
        displaySnapshot: { sourceLabel: 'Open Data Hub Italy' },
      });
    }

    return offers;
  }

  reprice(): Promise<NormalizedStayOffer> {
    return Promise.reject(
      new Error('Directory offers require direct property rate check.'),
    );
  }

  createBooking(command: LodgingBookingCommand): Promise<LodgingBookingResult> {
    return Promise.resolve({
      supplierReference: command.immutableClientReference,
      status: 'REJECTED',
      documentIds: [],
    });
  }

  getBookingByClientReference(): Promise<LodgingBookingResult | null> {
    return Promise.resolve(null);
  }

  cancelBooking(supplierReference: string): Promise<LodgingBookingResult> {
    return Promise.resolve({
      supplierReference,
      status: 'UNKNOWN',
      documentIds: [],
    });
  }
}
