import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CatalogService } from '../../catalog/catalog.service.js';
import { GLOBAL_CITY_BY_SLUG, haversineKm } from '../../catalog/market-catalog.js';
import {
  fetchWikipediaGeoPhotos,
  matchBestGeoPhoto,
  type GeoPhotoPoint,
} from '../../catalog/wikimedia-photos.js';
import type { BackendEnvironment } from '../../config/environment.js';
import type { OfferTierHint } from '../flights/flight-meta-directory.supplier.js';
import type {
  LodgingBookingCommand,
  LodgingBookingResult,
  LodgingSearchCommand,
  LodgingSupplierPort,
  NormalizedStayOffer,
} from '../lodging-supplier.port.js';
import { plusMinutesIso } from '../money-utils.js';

interface NominatimItem {
  osm_id?: number;
  osm_type?: string;
  lat?: string;
  lon?: string;
  category?: string;
  type?: string;
  name?: string;
  display_name?: string;
  namedetails?: Record<string, string>;
  extratags?: Record<string, string>;
  address?: Record<string, string>;
}

export interface StayPortalLink {
  readonly portal: string;
  readonly label: string;
  readonly url: string;
}

const LUXURY_KEYWORDS =
  /\b(four seasons|ritz|st\.?\s*regis|waldorf|kempinski|fairmont|intercontinental|mandarin|burj|palace|luxury|5[\s-]*star|five star|shangri|sofitel|hilton|marriott|jw|grand hyatt|raffles|banyan|aman|bulgari|arman[iy]|w hotel|sheraton|conrad|park hyatt|renaissance|jumeirah|address|atlantis|dusit|oberoi|nile ritz)\b/i;
const BUDGET_KEYWORDS =
  /\b(hostel|dorm|dormitor|youth|backpack|capsule|bed & breakfast|b&b|guesthouse|guest house|motel|budget|inn|foyer|student)\b/i;
const PREMIUM_KEYWORDS =
  /\b(resort|spa|boutique|suites|serviced|villa|executive|residence|penthouse|club|marina|tower|plaza|royal|rotana|movenpick|mövenpick|novotel|radisson|pullman|steigenberger)\b/i;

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
    @Optional() private readonly catalog?: CatalogService,
  ) {}

  isEnabled(): boolean {
    return this.config.get('ENABLE_OPEN_DATA_SOURCES', { infer: true });
  }

  async search(
    command: LodgingSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedStayOffer[]> {
    if (!this.isEnabled()) return [];

    const normalizedCity = command.city.trim().toLowerCase().replace(/[_\s]+/g, '-');
    const fallback = GLOBAL_CITY_BY_SLUG[normalizedCity];
    const resolved = this.catalog
      ? await this.catalog.resolveCityLocation(command.city, command.market)
      : null;

    const cityName = resolved?.name ?? fallback?.nameEn ?? command.city.trim();
    const citySlug = resolved?.slug ?? fallback?.slug ?? normalizedCity;
    const cityLat = resolved?.lat ?? fallback?.lat;
    const cityLon = resolved?.lon ?? fallback?.lon;
    const expectedCountry =
      resolved?.countryCode ??
      fallback?.market ??
      (command.market !== 'WW' ? command.market.toUpperCase() : undefined);

    if (!cityName || cityLat === undefined || cityLon === undefined) {
      return [];
    }

    const cacheKey = `${citySlug}:${expectedCountry ?? 'WW'}:${command.stayType}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return this.enrichWithCommandAndDistances(cached.offers, command, cityName);
    }

    const bbox = `${(cityLon - 0.18).toFixed(4)},${(cityLat + 0.18).toFixed(4)},${(cityLon + 0.18).toFixed(4)},${(cityLat - 0.18).toFixed(4)}`;
    const terms =
      command.stayType === 'STUDENT_HOUSING'
        ? ['hostel', 'dormitory', 'apartment']
        : command.stayType === 'LONG_TERM'
          ? ['apartment', 'guest house', 'hotel']
          : ['hotel', 'hostel', 'resort'];

    const [batches, areaPhotos] = await Promise.all([
      Promise.all(terms.map((term) => this.fetchNominatimBox(term, bbox, signal))),
      fetchWikipediaGeoPhotos(cityLat, cityLon, signal),
    ]);
    const merged = batches.flat();

    const now = new Date();
    const results: NormalizedStayOffer[] = [];
    const seenIds = new Set<string>();
    const coveredTiers = new Set<OfferTierHint>();

    for (const item of merged) {
      const englishName = item.namedetails?.['name:en']?.trim();
      const rawName = (englishName || item.name)?.trim();
      if (!rawName || rawName.length < 3 || /^(hotel|hostel|apartment)$/i.test(rawName)) {
        continue;
      }

      const offerId = `osm_${(item.osm_type ?? 'node')[0].toUpperCase()}_${item.osm_id ?? results.length}`;
      if (seenIds.has(offerId)) continue;
      seenIds.add(offerId);

      const lat = item.lat ? Number.parseFloat(item.lat) : undefined;
      const lon = item.lon ? Number.parseFloat(item.lon) : undefined;
      const distCenter =
        lat !== undefined && lon !== undefined && Number.isFinite(lat) && Number.isFinite(lon)
          ? haversineKm(lat, lon, cityLat, cityLon)
          : undefined;

      const tags = item.extratags ?? {};
      const explicitImage = extractExplicitPhotoUrl(tags.image);
      const areaPhoto = matchBestGeoPhoto(
        areaPhotos,
        rawName,
        lat,
        lon,
        results.length,
      );
      const resolvedPhoto = explicitImage ?? areaPhoto;
      const rawStars = tags.stars ? Number.parseFloat(tags.stars) : undefined;
      const stars =
        rawStars !== undefined && Number.isFinite(rawStars) && rawStars >= 1 && rawStars <= 5
          ? rawStars
          : undefined;
      const classification = classifyPropertyTier(
        rawName,
        item.type,
        command.stayType,
        stars,
      );
      for (const tier of classification.tiers) coveredTiers.add(tier);

      const osmUrl =
        item.osm_type && item.osm_id
          ? `https://www.openstreetmap.org/${item.osm_type}/${item.osm_id}`
          : lat !== undefined && lon !== undefined
            ? `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`
            : undefined;
      const portalLinks = buildStayPortalLinks(
        `${rawName} ${cityName}`,
        cityName,
        command,
      );

      const amenities: string[] = [];
      if (item.type) amenities.push(item.type.replace(/_/g, ' '));
      if (stars) amenities.push(`${stars}-star rated`);
      if (tags.internet_access === 'wlan' || tags.internet_access === 'yes') {
        amenities.push('Wi-Fi');
      }
      if (tags.air_conditioning === 'yes') amenities.push('AC');
      if (tags.swimming_pool === 'yes') amenities.push('Pool');

      const area =
        item.address?.suburb ??
        item.address?.neighbourhood ??
        item.address?.city_district ??
        item.address?.city ??
        cityName;

      results.push({
        supplier: this.id,
        supplierOfferId: offerId,
        sourceKind: 'OPEN_DIRECTORY',
        bookingMode: 'DIRECTORY_INFO',
        pricingAvailable: false,
        externalUrl: tags.website ?? portalLinks[0]?.url ?? osmUrl,
        checkedAt: now.toISOString(),
        expiresAt: plusMinutesIso(now, 180),
        supplierBaseMinor: 0n,
        currency: command.currency,
        mandatoryFeesMinor: 0n,
        propertyName: rawName,
        propertyType: classification.propertyType,
        area,
        address: item.display_name ?? cityName,
        lat,
        lon,
        distanceToCenterKm: distCenter,
        stars,
        billsIncluded: command.stayType === 'STUDENT_HOUSING' ? true : undefined,
        cancellationPolicy:
          'Verified OpenStreetMap property · Compare live nightly rates across Partner Portals',
        roomDescription: `${classification.categoryLabel} · Live rates available on Booking, Google Hotels, Airbnb & Agoda`,
        amenities,
        photos: resolvedPhoto ? [resolvedPhoto] : [],
        contactPhone: tags.phone ?? tags['contact:phone'],
        contactEmail: tags.email ?? tags['contact:email'],
        cancellationTerms: { osmUrl: osmUrl ?? null },
        displaySnapshot: {
          sourceLabel: 'OpenStreetMap Global Hospitality Directory',
          categoryLabel: classification.categoryLabel,
          tierHint: classification.tierHint,
          tiers: classification.tiers,
          osmUrl: osmUrl ?? null,
          officialWebsite: tags.website ?? null,
          portalLinks,
        },
      });
    }

    // Guarantee full 5-tier multi-portal coverage alongside real OSM properties
    for (const metaCard of buildCityTierPortalCards(cityName, command, now, areaPhotos)) {
      if (!coveredTiers.has(metaCard.tierHint) || results.length < 10) {
        results.push(metaCard.offer);
      }
    }

    this.cache.set(cacheKey, {
      expiresAt: Date.now() + 20 * 60_000,
      offers: results,
    });
    return this.enrichWithCommandAndDistances(results, command, cityName);
  }

  private async fetchNominatimBox(
    term: string,
    bbox: string,
    parentSignal: AbortSignal,
  ): Promise<NominatimItem[]> {
    const url =
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(term)}` +
      `&format=jsonv2&limit=12&viewbox=${encodeURIComponent(bbox)}&bounded=1` +
      `&extratags=1&namedetails=1&addressdetails=1`;
    try {
      const signal = AbortSignal.any([parentSignal, AbortSignal.timeout(5_500)]);
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CasovaTravelPlatform/2.0 (https://casova-app.web.app)',
        },
        signal,
      });
      if (!res.ok) return [];
      const items = (await res.json()) as NominatimItem[];
      return Array.isArray(items) ? items : [];
    } catch (error) {
      this.logger.warn(`Nominatim box query skipped: ${(error as Error).message}`);
      return [];
    }
  }

  private enrichWithCommandAndDistances(
    offers: NormalizedStayOffer[],
    command: LodgingSearchCommand,
    cityName: string,
  ): NormalizedStayOffer[] {
    return offers.map((offer) => {
      const distUni =
        command.universityLat !== undefined &&
        command.universityLon !== undefined &&
        offer.lat !== undefined &&
        offer.lon !== undefined
          ? haversineKm(
              offer.lat,
              offer.lon,
              command.universityLat,
              command.universityLon,
            )
          : offer.distanceToUniversityKm;

      const updatedPortalLinks = buildStayPortalLinks(
        offer.propertyName.includes(cityName)
          ? offer.propertyName
          : `${offer.propertyName} ${cityName}`,
        cityName,
        command,
      );

      const officialSite = offer.displaySnapshot?.officialWebsite as
        | string
        | undefined;

      return {
        ...offer,
        currency: command.currency,
        externalUrl: officialSite ?? updatedPortalLinks[0]?.url ?? offer.externalUrl,
        distanceToUniversityKm: distUni,
        displaySnapshot: {
          ...offer.displaySnapshot,
          portalLinks: updatedPortalLinks,
        },
      };
    });
  }

  reprice(): Promise<NormalizedStayOffer> {
    return Promise.reject(
      new Error('Directory properties open live rates on partner booking portals.'),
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

function classifyPropertyTier(
  name: string,
  osmValue: string | undefined,
  stayType: LodgingSearchCommand['stayType'],
  stars: number | undefined,
): {
  propertyType: string;
  categoryLabel: string;
  tierHint: OfferTierHint;
  tiers: OfferTierHint[];
} {
  const val = (osmValue ?? '').toLowerCase();
  if ((stars !== undefined && stars >= 5) || LUXURY_KEYWORDS.test(name)) {
    return {
      propertyType: 'LUXURY_HOTEL',
      categoryLabel: stars ? `${stars}-Star Luxury Hotel` : '5-Star & Luxury Hospitality',
      tierHint: 'highestPriced',
      tiers: ['highestPriced', 'premium'],
    };
  }
  if (val === 'hostel' || val === 'dormitory' || BUDGET_KEYWORDS.test(name)) {
    return {
      propertyType: val === 'dormitory' ? 'STUDENT_RESIDENCE' : 'HOSTEL',
      categoryLabel:
        stayType === 'STUDENT_HOUSING'
          ? 'Budget Student Dorm & Hostel'
          : 'Budget Hostel & Economy Stay',
      tierHint: 'cheapest',
      tiers: ['cheapest', 'goodDeals'],
    };
  }
  if (
    (stars !== undefined && stars >= 4) ||
    val === 'resort' ||
    PREMIUM_KEYWORDS.test(name)
  ) {
    return {
      propertyType: val === 'apartment' ? 'SERVICED_APARTMENT' : 'BOUTIQUE_HOTEL',
      categoryLabel: stars ? `${stars}-Star Premium Hotel` : 'Premium Boutique, Resort & Suites',
      tierHint: 'premium',
      tiers: ['premium', 'bestValue', 'highestPriced'],
    };
  }
  if (val === 'apartment' || val === 'guest_house' || val === 'motel') {
    return {
      propertyType: val === 'apartment' ? 'APARTMENT' : 'GUEST_HOUSE',
      categoryLabel: 'Apartments & Flexible Short/Long Stays',
      tierHint: 'goodDeals',
      tiers: ['goodDeals', 'bestValue', 'cheapest'],
    };
  }
  return {
    propertyType: 'HOTEL',
    categoryLabel: stars ? `${stars}-Star Verified Hotel` : 'Verified City Hotel',
    tierHint: 'bestValue',
    tiers: ['bestValue', 'goodDeals', 'premium'],
  };
}

function buildStayPortalLinks(
  queryTerm: string,
  cityName: string,
  command: LodgingSearchCommand,
): StayPortalLink[] {
  const guests = Math.max(1, command.guests);
  const currency = command.currency.toUpperCase();
  const checkIn = command.checkIn;
  const checkOut = command.checkOut;
  const qEncoded = encodeURIComponent(queryTerm);
  const cityEncoded = encodeURIComponent(cityName);

  return [
    {
      portal: 'Google Hotels',
      label: 'Compare All Portals (Google Hotels)',
      url: `https://www.google.com/travel/hotels/${cityEncoded}?q=${qEncoded}&checkin=${encodeURIComponent(checkIn)}&checkout=${encodeURIComponent(checkOut)}&adults=${guests}&curr=${encodeURIComponent(currency)}`,
    },
    {
      portal: 'Booking.com',
      label: 'Booking.com Live Rooms',
      url: `https://www.booking.com/searchresults.html?ss=${qEncoded}&checkin=${encodeURIComponent(checkIn)}&checkout=${encodeURIComponent(checkOut)}&group_adults=${guests}&selected_currency=${encodeURIComponent(currency)}`,
    },
    {
      portal: 'Airbnb',
      label: 'Airbnb Apartments & Monthly Stays',
      url: `https://www.airbnb.com/s/${cityEncoded}/homes?query=${qEncoded}&checkin=${encodeURIComponent(checkIn)}&checkout=${encodeURIComponent(checkOut)}&adults=${guests}`,
    },
    {
      portal: 'Hotels.com',
      label: 'Hotels.com Rewards & Suites',
      url: `https://www.hotels.com/Hotel-Search?destination=${qEncoded}&startDate=${encodeURIComponent(checkIn)}&endDate=${encodeURIComponent(checkOut)}&adults=${guests}&currency=${encodeURIComponent(currency)}`,
    },
    {
      portal: 'Hostelworld',
      label: 'Hostelworld Budget Beds & Dorms',
      url: `https://www.hostelworld.com/st/hostels/?search_keywords=${cityEncoded}&dateFrom=${encodeURIComponent(checkIn)}&dateTo=${encodeURIComponent(checkOut)}&number_of_guests=${guests}`,
    },
    {
      portal: 'Agoda',
      label: 'Agoda MENA, Asia & Global Deals',
      url: `https://www.agoda.com/search?textToSearch=${qEncoded}&checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}&adults=${guests}&currency=${encodeURIComponent(currency)}`,
    },
  ];
}

function buildCityTierPortalCards(
  cityName: string,
  command: LodgingSearchCommand,
  now: Date,
  areaPhotos: readonly GeoPhotoPoint[] = [],
): Array<{ tierHint: OfferTierHint; offer: NormalizedStayOffer }> {
  const links = buildStayPortalLinks(cityName, cityName, command);
  const templates: Array<{
    suffix: string;
    name: string;
    type: string;
    categoryLabel: string;
    tierHint: OfferTierHint;
    tiers: OfferTierHint[];
    linkIdx: number;
    desc: string;
  }> = [
    {
      suffix: 'portal-hostelworld',
      name: `${cityName} Cheapest Hostels & Student Beds`,
      type: 'HOSTEL',
      categoryLabel: 'Cheapest Shared & Private Budget Rooms',
      tierHint: 'cheapest',
      tiers: ['cheapest', 'goodDeals'],
      linkIdx: 4,
      desc: 'Compare lowest-cost hostels, dorms, and budget student rooms worldwide',
    },
    {
      suffix: 'portal-booking-value',
      name: `${cityName} Booking.com All-Hotel & Value Matrix`,
      type: 'HOTEL',
      categoryLabel: 'Best-Value Verified Hotels',
      tierHint: 'bestValue',
      tiers: ['bestValue', 'goodDeals'],
      linkIdx: 1,
      desc: 'Compare free-cancellation hotels, guesthouses, and aparthotels',
    },
    {
      suffix: 'portal-airbnb-stays',
      name: `${cityName} Apartments, Studios & Long-Term Stays`,
      type: 'APARTMENT',
      categoryLabel: 'Monthly & Weekly Apartments',
      tierHint: 'goodDeals',
      tiers: ['goodDeals', 'bestValue', 'cheapest'],
      linkIdx: 2,
      desc: 'Full apartments, shared flats, and student monthly discounts on Airbnb',
    },
    {
      suffix: 'portal-agoda-premium',
      name: `${cityName} Boutique 4-Star & Serviced Hotels`,
      type: 'BOUTIQUE_HOTEL',
      categoryLabel: 'Premium Boutique & 4-Star Suites',
      tierHint: 'premium',
      tiers: ['premium', 'bestValue'],
      linkIdx: 5,
      desc: 'Compare member-rate boutique hotels, executive suites, and serviced apartments',
    },
    {
      suffix: 'portal-hotels-luxury',
      name: `${cityName} 5-Star Luxury Hotels & Flagship Resorts`,
      type: 'LUXURY_HOTEL',
      categoryLabel: 'Luxury & Executive Hospitality',
      tierHint: 'highestPriced',
      tiers: ['highestPriced', 'premium'],
      linkIdx: 3,
      desc: 'Five-star flagship hotels, spa resorts, and full-service luxury suites',
    },
  ];

  return templates.map((t, idx) => {
    const matchedPhoto =
      areaPhotos[(idx + 1) % Math.max(1, areaPhotos.length)]?.url;
    return {
      tierHint: t.tierHint,
      offer: {
        supplier: 'openstreetmap_directory',
        supplierOfferId: `meta_${command.city.toLowerCase()}_${t.suffix}`,
        sourceKind: 'OPEN_DIRECTORY',
        bookingMode: 'DIRECTORY_INFO',
        pricingAvailable: false,
        externalUrl: links[t.linkIdx]?.url ?? links[0].url,
        checkedAt: now.toISOString(),
        expiresAt: plusMinutesIso(now, 180),
        supplierBaseMinor: 0n,
        currency: command.currency,
        mandatoryFeesMinor: 0n,
        propertyName: t.name,
        propertyType: t.type,
        area: cityName,
        address: `${cityName} · Live Multi-Portal Search`,
        cancellationPolicy:
          'Live rates, room photos & instant checkout available across partner booking sites',
        roomDescription: t.desc,
        amenities: ['Instant portal compare', 'Worldwide inventory'],
        photos: matchedPhoto ? [matchedPhoto] : [],
        cancellationTerms: {},
        displaySnapshot: {
          sourceLabel: 'Global Hospitality Portal Matrix',
          categoryLabel: t.categoryLabel,
          tierHint: t.tierHint,
          tiers: t.tiers,
          portalLinks: links,
        },
      },
    };
  });
}

function extractExplicitPhotoUrl(rawImage: string | undefined): string | undefined {
  if (!rawImage) return undefined;
  const trimmed = rawImage.trim();
  if (
    /^https:\/\/.+\.(jpe?g|png|webp)(\?.*)?$/i.test(trimmed) ||
    trimmed.startsWith('https://upload.wikimedia.org/')
  ) {
    return trimmed;
  }
  return undefined;
}
