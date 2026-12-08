import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BackendEnvironment } from '../../config/environment.js';
import { CITY_BY_SLUG, haversineKm } from '../../catalog/market-catalog.js';
import type {
  LodgingBookingCommand,
  LodgingBookingResult,
  LodgingSearchCommand,
  LodgingSupplierPort,
  NormalizedStayOffer,
} from '../lodging-supplier.port.js';
import { plusMinutesIso } from '../money-utils.js';

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    city?: string;
    district?: string;
    countrycode?: string;
  };
}

@Injectable()
export class OsmOverpassLodgingSupplier implements LodgingSupplierPort {
  readonly id = 'openstreetmap_directory';
  private readonly logger = new Logger(OsmOverpassLodgingSupplier.name);
  private readonly cache = new Map<
    string,
    { expiresAt: number; offers: NormalizedStayOffer[] }
  >();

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
    if (!this.isEnabled()) return [];
    const city = CITY_BY_SLUG[command.city];
    if (!city) return [];

    const cacheKey = `${city.slug}:${command.stayType}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return this.enrichUniversityDistance(cached.offers, command);
    }

    const queries =
      command.stayType === 'SHORT_STAY'
        ? [`hotel ${city.nameEn}`, `hostel ${city.nameEn}`, `guest house ${city.nameEn}`]
        : command.stayType === 'STUDENT_HOUSING'
          ? [`student residence ${city.nameEn}`, `university hostel ${city.nameEn}`, `foyer etudiant ${city.nameEn}`]
          : [`apartment ${city.nameEn}`, `studio residence ${city.nameEn}`, `guesthouse ${city.nameEn}`];

    const settled = await Promise.all(
      queries.map(async (term) => {
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(term)}&lat=${city.lat}&lon=${city.lon}&limit=15`;
        try {
          const response = await fetch(url, {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'CasovaRelocationPlatform/1.0',
            },
            signal,
          });
          if (!response.ok) return [] as PhotonFeature[];
          const json = (await response.json()) as { features?: PhotonFeature[] };
          return json.features ?? [];
        } catch {
          return [] as PhotonFeature[];
        }
      }),
    );

    const mergedFeatures = settled.flat();
    if (mergedFeatures.length === 0) {
      this.logger.warn(`OSM Photon returned zero features for ${city.nameEn}`);
    }

    const now = new Date();
    const results: NormalizedStayOffer[] = [];
    const seenIds = new Set<string>();

    for (const f of mergedFeatures) {
      const props = f.properties ?? {};
      const name = props.name?.trim();
      if (!name || name.length < 3 || /^hotel$/i.test(name)) continue;
      if (
        props.countrycode &&
        props.countrycode.toUpperCase() !== command.market
      ) {
        continue;
      }

      const lon = f.geometry?.coordinates?.[0];
      const lat = f.geometry?.coordinates?.[1];
      const distCenter =
        lat !== undefined && lon !== undefined
          ? haversineKm(lat, lon, city.lat, city.lon)
          : undefined;
      if (distCenter !== undefined && distCenter > 30) continue;

      const offerId = `osm_${props.osm_type ?? 'N'}_${props.osm_id ?? results.length}`;
      if (seenIds.has(offerId)) continue;
      seenIds.add(offerId);

      const addressParts = [
        props.street,
        props.housenumber,
        props.postcode,
        props.city ?? city.nameEn,
      ].filter(Boolean);

      const mapUrl =
        lat !== undefined && lon !== undefined
          ? `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`
          : undefined;

      results.push({
        supplier: this.id,
        supplierOfferId: offerId,
        sourceKind: 'OPEN_DIRECTORY',
        bookingMode: 'DIRECTORY_INFO',
        pricingAvailable: false,
        externalUrl: mapUrl,
        checkedAt: now.toISOString(),
        expiresAt: plusMinutesIso(now, 180),
        supplierBaseMinor: 0n,
        currency: command.currency,
        mandatoryFeesMinor: 0n,
        propertyName: name,
        propertyType:
          props.osm_value?.toUpperCase() ??
          (command.stayType === 'STUDENT_HOUSING'
            ? 'STUDENT_RESIDENCE'
            : 'HOTEL'),
        area: props.district ?? props.city ?? city.nameEn,
        address: addressParts.join(', ') || undefined,
        lat,
        lon,
        distanceToCenterKm: distCenter,
        cancellationPolicy:
          'OpenStreetMap verified property — check direct rate or connect LiteAPI/Duffel',
        roomDescription: props.osm_value
          ? `OSM category: ${props.osm_value}`
          : 'OpenStreetMap location',
        amenities: constAmenities(props.osm_value),
        cancellationTerms: { osmUrl: mapUrl ?? null },
        displaySnapshot: {
          sourceLabel: 'OpenStreetMap Verified Directory',
        },
      });
    }

    this.cache.set(cacheKey, {
      expiresAt: Date.now() + 15 * 60_000,
      offers: results,
    });
    return this.enrichUniversityDistance(results, command);
  }

  private enrichUniversityDistance(
    offers: NormalizedStayOffer[],
    command: LodgingSearchCommand,
  ): NormalizedStayOffer[] {
    if (
      command.universityLat === undefined ||
      command.universityLon === undefined
    ) {
      return offers;
    }
    return offers.map((offer) => ({
      ...offer,
      distanceToUniversityKm:
        offer.lat !== undefined && offer.lon !== undefined
          ? haversineKm(
              offer.lat,
              offer.lon,
              command.universityLat!,
              command.universityLon!,
            )
          : undefined,
    }));
  }

  reprice(): Promise<NormalizedStayOffer> {
    return Promise.reject(
      new Error('Directory properties require a commercial rate supplier.'),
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

function constAmenities(osmValue?: string): string[] {
  if (!osmValue) return [];
  return [osmValue.replace(/_/g, ' ')];
}
