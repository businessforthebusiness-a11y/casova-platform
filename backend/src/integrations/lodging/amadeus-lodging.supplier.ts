import { Injectable, Logger, Optional } from '@nestjs/common';
import { CatalogService } from '../../catalog/catalog.service.js';
import { GLOBAL_CITY_BY_SLUG, haversineKm } from '../../catalog/market-catalog.js';
import { AmadeusAuthClient } from '../amadeus-auth.js';
import type {
  LodgingBookingCommand,
  LodgingBookingResult,
  LodgingSearchCommand,
  LodgingSupplierPort,
  NormalizedStayOffer,
} from '../lodging-supplier.port.js';
import { decimalToMinorUnits, plusMinutesIso } from '../money-utils.js';

interface AmadeusHotelOfferEnvelope {
  hotel?: {
    hotelId?: string;
    name?: string;
    cityCode?: string;
    latitude?: number;
    longitude?: number;
    rating?: string;
  };
  offers?: Array<{
    id: string;
    price?: { currency?: string; total?: string; base?: string };
    policies?: {
      cancellations?: Array<{ deadline?: string; type?: string }>;
    };
    room?: {
      typeEstimated?: { category?: string; beds?: number; bedType?: string };
      description?: { text?: string };
    };
  }>;
}

@Injectable()
export class AmadeusLodgingSupplier implements LodgingSupplierPort {
  readonly id = 'amadeus_hotels';
  private readonly logger = new Logger(AmadeusLodgingSupplier.name);

  constructor(
    private readonly amadeus: AmadeusAuthClient,
    @Optional() private readonly catalog?: CatalogService,
  ) {}

  isEnabled(): boolean {
    return this.amadeus.isEnabled();
  }

  async search(
    command: LodgingSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedStayOffer[]> {
    if (!this.isEnabled()) return [];
    const city =
      (await this.catalog?.resolveCityLocation(command.city, command.market)) ??
      GLOBAL_CITY_BY_SLUG[command.city.trim().toLowerCase()];
    if (!city) return [];

    const token = await this.amadeus.getAccessToken(signal);
    const listUrl =
      `${this.amadeus.getBaseUrl()}/v1/reference-data/locations/hotels/by-geocode` +
      `?latitude=${city.lat}&longitude=${city.lon}&radius=12&radiusUnit=KM&hotelSource=ALL`;

    const listRes = await fetch(listUrl, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal,
    });
    if (!listRes.ok) {
      this.logger.warn(`Amadeus hotel list HTTP ${listRes.status}`);
      throw new Error(`AMADEUS_HOTELS_LIST_${listRes.status}`);
    }
    const listJson = (await listRes.json()) as {
      data?: Array<{ hotelId?: string }>;
    };
    const hotelIds = (listJson.data ?? [])
      .map((h) => h.hotelId)
      .filter((id): id is string => Boolean(id))
      .slice(0, 20);
    if (hotelIds.length === 0) return [];

    const offerParams = new URLSearchParams({
      hotelIds: hotelIds.join(','),
      adults: String(command.guests),
      checkInDate: command.checkIn,
      checkOutDate: command.checkOut,
      currency: command.currency,
      bestRateOnly: 'true',
    });

    const offersRes = await fetch(
      `${this.amadeus.getBaseUrl()}/v3/shopping/hotel-offers?${offerParams.toString()}`,
      {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        signal,
      },
    );
    if (!offersRes.ok) {
      throw new Error(`AMADEUS_HOTEL_OFFERS_${offersRes.status}`);
    }

    const offersJson = (await offersRes.json()) as {
      data?: AmadeusHotelOfferEnvelope[];
    };
    const now = new Date();
    const results: NormalizedStayOffer[] = [];
    for (const item of offersJson.data ?? []) {
      const offer = item.offers?.[0];
      if (!offer || !item.hotel?.name) continue;
      results.push(this.normalizeHotelOffer(item, offer, command, city, now));
    }
    return results;
  }

  async reprice(
    supplierOfferId: string,
    signal: AbortSignal,
  ): Promise<NormalizedStayOffer> {
    const token = await this.amadeus.getAccessToken(signal);
    const res = await fetch(
      `${this.amadeus.getBaseUrl()}/v3/shopping/hotel-offers/${encodeURIComponent(supplierOfferId)}`,
      {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        signal,
      },
    );
    if (!res.ok) throw new Error(`AMADEUS_HOTEL_REPRICE_${res.status}`);
    const json = (await res.json()) as { data?: AmadeusHotelOfferEnvelope };
    const offer = json.data?.offers?.[0];
    if (!json.data || !offer) throw new Error('AMADEUS_HOTEL_OFFER_MISSING');
    return this.normalizeHotelOffer(
      json.data,
      offer,
      {
        market: 'IT',
        city: 'rome',
        stayType: 'SHORT_STAY',
        checkIn: '',
        checkOut: '',
        guests: 1,
        currency: offer.price?.currency ?? 'EUR',
      },
      GLOBAL_CITY_BY_SLUG.rome,
      new Date(),
    );
  }

  async createBooking(
    command: LodgingBookingCommand,
    signal: AbortSignal,
  ): Promise<LodgingBookingResult> {
    const token = await this.amadeus.getAccessToken(signal);
    const res = await fetch(
      `${this.amadeus.getBaseUrl()}/v2/booking/hotel-orders`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          data: {
            type: 'hotel-order',
            guests: [
              {
                tid: 1,
                title: 'MR',
                firstName: command.leadGuest.givenName,
                lastName: command.leadGuest.familyName,
                email: command.leadGuest.email ?? 'guest@casova.app',
              },
            ],
            roomAssociations: [
              {
                guestReferences: [{ guestReference: '1' }],
                hotelOfferId: command.supplierOfferId,
              },
            ],
          },
        }),
        signal,
      },
    );
    if (!res.ok) {
      return {
        supplierReference: command.immutableClientReference,
        status: res.status >= 500 ? 'UNKNOWN' : 'REJECTED',
        documentIds: [],
      };
    }
    const json = (await res.json()) as {
      data?: { id?: string; associatedRecords?: Array<{ reference?: string }> };
    };
    const ref =
      json.data?.associatedRecords?.[0]?.reference ??
      json.data?.id ??
      command.immutableClientReference;
    return {
      supplierReference: ref,
      status: 'CONFIRMED',
      documentIds: [`HTL-${ref}`],
    };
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

  private normalizeHotelOffer(
    item: AmadeusHotelOfferEnvelope,
    offer: NonNullable<AmadeusHotelOfferEnvelope['offers']>[number],
    command: LodgingSearchCommand,
    city: { name?: string; nameEn?: string; lat: number; lon: number },
    now: Date,
  ): NormalizedStayOffer {
    const currency = (offer.price?.currency ?? command.currency).toUpperCase();
    const totalMinor = decimalToMinorUnits(offer.price?.total ?? '0');
    const baseMinor = decimalToMinorUnits(offer.price?.base ?? offer.price?.total ?? '0');
    const feeMinor = totalMinor > baseMinor ? totalMinor - baseMinor : 0n;
    const lat = item.hotel?.latitude;
    const lon = item.hotel?.longitude;
    const stars = item.hotel?.rating ? Number(item.hotel.rating) : undefined;
    const cancellable = Boolean(offer.policies?.cancellations?.length);

    return {
      supplier: this.id,
      supplierOfferId: offer.id,
      sourceKind: 'LIVE_API',
      bookingMode: 'DIRECT_IN_APP',
      pricingAvailable: totalMinor > 0n,
      checkedAt: now.toISOString(),
      expiresAt: plusMinutesIso(now, 20),
      supplierBaseMinor: baseMinor,
      currency,
      mandatoryFeesMinor: feeMinor,
      propertyName: item.hotel?.name ?? 'Hotel',
      propertyType: 'HOTEL',
      area: item.hotel?.cityCode ?? city.name ?? city.nameEn ?? command.city,
      lat,
      lon,
      distanceToCenterKm:
        lat !== undefined && lon !== undefined
          ? haversineKm(lat, lon, city.lat, city.lon)
          : undefined,
      distanceToUniversityKm:
        lat !== undefined &&
        lon !== undefined &&
        command.universityLat !== undefined &&
        command.universityLon !== undefined
          ? haversineKm(lat, lon, command.universityLat, command.universityLon)
          : undefined,
      stars: Number.isFinite(stars) ? stars : undefined,
      cancellable,
      cancellationPolicy: offer.policies?.cancellations?.[0]?.deadline
        ? `Free cancellation until ${offer.policies.cancellations[0].deadline}`
        : 'See supplier cancellation terms',
      roomDescription:
        offer.room?.description?.text ??
        offer.room?.typeEstimated?.category ??
        'Hotel room',
      cancellationTerms: { offerId: offer.id },
      displaySnapshot: { sourceLabel: 'Amadeus Hotel Network' },
    };
  }
}
