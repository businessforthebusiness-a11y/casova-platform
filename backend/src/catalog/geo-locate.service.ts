import { Injectable, Logger, Optional } from '@nestjs/common';
import { CatalogService } from './catalog.service.js';
import {
  WORLDWIDE_AIRPORTS,
  nearestWorldwideAirport,
  searchWorldwideAirports,
  type GlobalAirportEntry,
} from './global-airports.js';
import { GLOBAL_CITY_BY_SLUG, haversineKm } from './market-catalog.js';

export interface LocatedPlace {
  readonly detected: boolean;
  readonly source: 'gps' | 'edge_geo' | 'default';
  readonly countryCode: string;
  readonly countryName: string;
  readonly countryNameAr: string;
  readonly citySlug: string;
  readonly cityName: string;
  readonly cityNameAr: string;
  readonly currency: string;
  readonly primaryAirport: string;
  readonly airportName: string;
  readonly lat: number;
  readonly lon: number;
}

const COUNTRY_DEFAULT_CURRENCY: Readonly<Record<string, string>> = {
  EG: 'EGP',
  AE: 'AED',
  SA: 'SAR',
  QA: 'QAR',
  KW: 'KWD',
  BH: 'BHD',
  OM: 'OMR',
  JO: 'JOD',
  LB: 'LBP',
  MA: 'MAD',
  TN: 'TND',
  DZ: 'DZD',
  IQ: 'IQD',
  GB: 'GBP',
  US: 'USD',
  CA: 'CAD',
  AU: 'AUD',
  CH: 'CHF',
  TR: 'TRY',
  JP: 'JPY',
  SG: 'SGD',
  TH: 'THB',
  MY: 'MYR',
  ID: 'IDR',
  IN: 'INR',
  CN: 'CNY',
  KR: 'KRW',
  BR: 'BRL',
  MX: 'MXN',
  ZA: 'ZAR',
  SE: 'SEK',
  NO: 'NOK',
  DK: 'DKK',
  PL: 'PLN',
  CZ: 'CZK',
  HU: 'HUF',
  RO: 'RON',
  IT: 'EUR',
  FR: 'EUR',
  DE: 'EUR',
  ES: 'EUR',
  NL: 'EUR',
  PT: 'EUR',
  GR: 'EUR',
  AT: 'EUR',
  BE: 'EUR',
  IE: 'EUR',
  FI: 'EUR',
};

const EN_REGION = new Intl.DisplayNames(['en'], { type: 'region' });
const AR_REGION = new Intl.DisplayNames(['ar'], { type: 'region' });

/**
 * Resolves the user's current city, country, local currency, and nearest international airport
 * from live GPS coordinates or Cloudflare/Vercel Geo-IP edge headers.
 */
@Injectable()
export class GeoLocateService {
  private readonly logger = new Logger(GeoLocateService.name);

  constructor(@Optional() private readonly catalog?: CatalogService) {}

  async locateUser(params: {
    lat?: number;
    lon?: number;
    headers?: Record<string, string | string[] | undefined>;
  }): Promise<LocatedPlace> {
    if (
      params.lat !== undefined &&
      params.lon !== undefined &&
      Number.isFinite(params.lat) &&
      Number.isFinite(params.lon) &&
      Math.abs(params.lat) <= 90 &&
      Math.abs(params.lon) <= 180
    ) {
      return this.resolveFromCoordinates(params.lat, params.lon, 'gps');
    }

    const headers = params.headers ?? {};
    const countryHeader = readHeader(headers, 'x-casova-geo-country') ??
      readHeader(headers, 'x-vercel-ip-country') ??
      readHeader(headers, 'cf-ipcountry');
    const rawCityHeader = readHeader(headers, 'x-casova-geo-city') ??
      readHeader(headers, 'x-vercel-ip-city');
    const latHeader = Number.parseFloat(
      readHeader(headers, 'x-casova-geo-lat') ??
        readHeader(headers, 'x-vercel-ip-latitude') ??
        '',
    );
    const lonHeader = Number.parseFloat(
      readHeader(headers, 'x-casova-geo-lon') ??
        readHeader(headers, 'x-vercel-ip-longitude') ??
        '',
    );

    const countryCode = countryHeader?.trim().toUpperCase();
    const validCountry =
      countryCode && /^[A-Z]{2}$/.test(countryCode) && countryCode !== 'XX' && countryCode !== 'T1'
        ? countryCode
        : undefined;
    const cityFromHeader = rawCityHeader ? safeDecode(rawCityHeader).trim() : undefined;

    if (validCountry || (Number.isFinite(latHeader) && Number.isFinite(lonHeader))) {
      return this.resolveFromEdgeGeo({
        countryCode: validCountry,
        cityName: cityFromHeader,
        lat: Number.isFinite(latHeader) ? latHeader : undefined,
        lon: Number.isFinite(lonHeader) ? lonHeader : undefined,
      });
    }

    return buildDefaultEgyptPlace();
  }

  private async resolveFromCoordinates(
    lat: number,
    lon: number,
    source: 'gps' | 'edge_geo',
  ): Promise<LocatedPlace> {
    const nearestAirport = nearestWorldwideAirport(lat, lon);
    const reverse = await this.reverseNominatim(lat, lon);

    const countryCode = reverse?.countryCode ?? nearestAirport.countryCode;
    const matchedHub = findBestMatchingAirport(
      reverse?.city,
      countryCode,
      lat,
      lon,
      nearestAirport,
    );

    const resolvedCity = this.catalog
      ? await this.catalog.resolveCityLocation(
          reverse?.city ?? matchedHub.city,
          countryCode,
        )
      : null;

    const cityName = reverse?.city ?? resolvedCity?.name ?? matchedHub.city;
    const citySlug = resolvedCity?.slug ?? toCitySlug(cityName);

    return {
      detected: true,
      source,
      countryCode,
      countryName: safeRegionName(EN_REGION, countryCode, matchedHub.countryEn),
      countryNameAr: safeRegionName(AR_REGION, countryCode, matchedHub.countryAr),
      citySlug,
      cityName,
      cityNameAr: matchedHub.cityAr?.split(' ')[0] ?? cityName,
      currency: COUNTRY_DEFAULT_CURRENCY[countryCode] ?? matchedHub.currency ?? 'USD',
      primaryAirport: matchedHub.iata,
      airportName: `${matchedHub.city} (${matchedHub.iata})`,
      lat,
      lon,
    };
  }

  private async resolveFromEdgeGeo(geo: {
    countryCode?: string;
    cityName?: string;
    lat?: number;
    lon?: number;
  }): Promise<LocatedPlace> {
    const nearestByCoord =
      geo.lat !== undefined && geo.lon !== undefined
        ? nearestWorldwideAirport(geo.lat, geo.lon)
        : undefined;

    const matchedAirport = findBestMatchingAirport(
      geo.cityName,
      geo.countryCode,
      geo.lat,
      geo.lon,
      nearestByCoord,
    );

    const resolvedCity =
      geo.cityName && this.catalog
        ? await this.catalog.resolveCityLocation(geo.cityName, geo.countryCode)
        : null;

    const countryCode = geo.countryCode ?? matchedAirport.countryCode;
    const cityName = resolvedCity?.name ?? geo.cityName ?? matchedAirport.city;
    const citySlug = resolvedCity?.slug ?? toCitySlug(cityName);
    const lat = geo.lat ?? resolvedCity?.lat ?? matchedAirport.lat;
    const lon = geo.lon ?? resolvedCity?.lon ?? matchedAirport.lon;

    return {
      detected: true,
      source: 'edge_geo',
      countryCode,
      countryName: safeRegionName(EN_REGION, countryCode, matchedAirport.countryEn),
      countryNameAr: safeRegionName(AR_REGION, countryCode, matchedAirport.countryAr),
      citySlug,
      cityName,
      cityNameAr: matchedAirport.cityAr?.split(' ')[0] ?? cityName,
      currency: COUNTRY_DEFAULT_CURRENCY[countryCode] ?? matchedAirport.currency ?? 'USD',
      primaryAirport: matchedAirport.iata,
      airportName: `${matchedAirport.city} (${matchedAirport.iata})`,
      lat,
      lon,
    };
  }

  private async reverseNominatim(
    lat: number,
    lon: number,
  ): Promise<{ city?: string; countryCode?: string } | null> {
    try {
      const url =
        `https://nominatim.openstreetmap.org/reverse?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}` +
        `&format=jsonv2&addressdetails=1&accept-language=en`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CasovaTravelPlatform/2.0 (https://casova-app.web.app)',
        },
        signal: AbortSignal.timeout(4_500),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        address?: {
          city?: string;
          town?: string;
          village?: string;
          municipality?: string;
          state?: string;
          country_code?: string;
        };
      };
      const addr = json.address;
      if (!addr) return null;
      const city =
        addr.city ?? addr.town ?? addr.municipality ?? addr.village ?? addr.state;
      const cc = addr.country_code?.trim().toUpperCase();
      return {
        city,
        countryCode: cc && /^[A-Z]{2}$/.test(cc) ? cc : undefined,
      };
    } catch (error) {
      this.logger.warn(`Reverse geocode skipped: ${(error as Error).message}`);
      return null;
    }
  }
}

function findBestMatchingAirport(
  cityName: string | undefined,
  countryCode: string | undefined,
  lat: number | undefined,
  lon: number | undefined,
  fallbackNearest?: GlobalAirportEntry,
): GlobalAirportEntry {
  if (cityName) {
    const cityHits = searchWorldwideAirports(cityName);
    const sameCountry = countryCode
      ? cityHits.find((a) => a.countryCode === countryCode)
      : cityHits[0];
    if (sameCountry) return sameCountry;
  }

  if (countryCode) {
    const inCountry = WORLDWIDE_AIRPORTS.filter(
      (a) => a.countryCode === countryCode,
    );
    if (inCountry.length > 0) {
      if (lat !== undefined && lon !== undefined) {
        return [...inCountry].sort(
          (a, b) => haversineKm(lat, lon, a.lat, a.lon) - haversineKm(lat, lon, b.lat, b.lon),
        )[0];
      }
      return inCountry[0];
    }
  }

  return fallbackNearest ?? WORLDWIDE_AIRPORTS[0];
}

function buildDefaultEgyptPlace(): LocatedPlace {
  const cairo = GLOBAL_CITY_BY_SLUG.cairo;
  return {
    detected: false,
    source: 'default',
    countryCode: 'EG',
    countryName: 'Egypt',
    countryNameAr: 'مصر',
    citySlug: 'cairo',
    cityName: cairo?.nameEn ?? 'Cairo',
    cityNameAr: 'القاهرة',
    currency: 'EGP',
    primaryAirport: 'CAI',
    airportName: 'Cairo (CAI)',
    lat: cairo?.lat ?? 30.0444,
    lon: cairo?.lon ?? 31.2357,
  };
}

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const raw = headers[key] ?? headers[key.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return raw;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function safeRegionName(
  formatter: Intl.DisplayNames,
  code: string,
  fallback: string,
): string {
  try {
    return formatter.of(code) ?? fallback;
  } catch {
    return fallback;
  }
}

function toCitySlug(cityName: string): string {
  return cityName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'cairo';
}
