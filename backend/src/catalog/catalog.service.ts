import { Injectable, Logger } from '@nestjs/common';
import {
  AIRPORT_DIRECTORY,
  CITY_BY_SLUG,
  GLOBAL_CITY_BY_SLUG,
  GLOBAL_HUB_CITIES,
  SUPPORTED_CITIES,
  type CityDescriptor,
  type MarketCode,
} from './market-catalog.js';
import {
  GLOBAL_AIRPORT_BY_IATA,
  nearestWorldwideAirport,
  searchWorldwideAirports,
} from './global-airports.js';

export interface UniversityItem {
  id: string;
  name: string;
  market: MarketCode;
  city: string;
  lat: number | null;
  lon: number | null;
  homepageUrl: string | null;
  source: 'openalex' | 'curated';
}

export interface FxRatesSnapshot {
  base: string;
  asOfDate: string;
  fetchedAt: string;
  rates: Record<string, number>;
  source: string;
}

export interface WeatherSnapshot {
  city: string;
  temperatureC: number | null;
  windKmh: number | null;
  weatherCode: number | null;
  dailyMinC: number | null;
  dailyMaxC: number | null;
  fetchedAt: string;
  source: string;
}

export interface ResolvedPlace {
  slug: string;
  name: string;
  countryCode: string;
  currency: string;
  lat: number;
  lon: number;
  primaryAirport?: string;
  nearbyAirports: readonly string[];
  relocationGuideUrl?: string;
}

const CURATED_UNIVERSITIES: readonly UniversityItem[] = [
  {
    id: 'sapienza-rome',
    name: 'Sapienza University of Rome',
    market: 'IT',
    city: 'Rome',
    lat: 41.9038,
    lon: 12.5158,
    homepageUrl: 'https://www.uniroma1.it',
    source: 'curated',
  },
  {
    id: 'polimi-milan',
    name: 'Politecnico di Milano',
    market: 'IT',
    city: 'Milan',
    lat: 45.4781,
    lon: 9.2277,
    homepageUrl: 'https://www.polimi.it',
    source: 'curated',
  },
  {
    id: 'unibo-bologna',
    name: 'University of Bologna',
    market: 'IT',
    city: 'Bologna',
    lat: 44.4968,
    lon: 11.3526,
    homepageUrl: 'https://www.unibo.it',
    source: 'curated',
  },
  {
    id: 'sorbonne-paris',
    name: 'Sorbonne Université',
    market: 'FR',
    city: 'Paris',
    lat: 48.8473,
    lon: 2.3574,
    homepageUrl: 'https://www.sorbonne-universite.fr',
    source: 'curated',
  },
  {
    id: 'univ-lyon1',
    name: 'Université Claude Bernard Lyon 1',
    market: 'FR',
    city: 'Lyon',
    lat: 45.7815,
    lon: 4.8685,
    homepageUrl: 'https://www.univ-lyon1.fr',
    source: 'curated',
  },
  {
    id: 'ucl-london',
    name: 'University College London (UCL)',
    market: 'GB',
    city: 'London',
    lat: 51.5246,
    lon: -0.134,
    homepageUrl: 'https://www.ucl.ac.uk',
    source: 'curated',
  },
  {
    id: 'uom-manchester',
    name: 'University of Manchester',
    market: 'GB',
    city: 'Manchester',
    lat: 53.4668,
    lon: -2.2339,
    homepageUrl: 'https://www.manchester.ac.uk',
    source: 'curated',
  },
];

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);
  private fxCache?: { expiresAt: number; data: FxRatesSnapshot };
  private readonly uniCache = new Map<
    string,
    { expiresAt: number; data: UniversityItem[] }
  >();
  private readonly weatherCache = new Map<
    string,
    { expiresAt: number; data: WeatherSnapshot }
  >();
  private readonly placeCache = new Map<
    string,
    { expiresAt: number; data: ResolvedPlace }
  >();

  listMarkets() {
    return [
      {
        code: 'WW',
        name: 'Worldwide (All Countries)',
        currency: 'USD',
        languages: ['en', 'fr', 'it'],
        cities: GLOBAL_HUB_CITIES,
      },
      {
        code: 'EG',
        name: 'Egypt',
        currency: 'EGP',
        languages: ['en', 'fr', 'it'],
        cities: GLOBAL_HUB_CITIES.filter((c) => c.market === 'EG'),
      },
      {
        code: 'AE',
        name: 'United Arab Emirates',
        currency: 'AED',
        languages: ['en', 'fr', 'it'],
        cities: GLOBAL_HUB_CITIES.filter((c) => c.market === 'AE'),
      },
      {
        code: 'SA',
        name: 'Saudi Arabia',
        currency: 'SAR',
        languages: ['en', 'fr', 'it'],
        cities: GLOBAL_HUB_CITIES.filter((c) => c.market === 'SA'),
      },
      {
        code: 'QA',
        name: 'Qatar',
        currency: 'QAR',
        languages: ['en', 'fr', 'it'],
        cities: GLOBAL_HUB_CITIES.filter((c) => c.market === 'QA'),
      },
      {
        code: 'KW',
        name: 'Kuwait',
        currency: 'KWD',
        languages: ['en', 'fr', 'it'],
        cities: GLOBAL_HUB_CITIES.filter((c) => c.market === 'KW'),
      },
      {
        code: 'BH',
        name: 'Bahrain',
        currency: 'BHD',
        languages: ['en', 'fr', 'it'],
        cities: GLOBAL_HUB_CITIES.filter((c) => c.market === 'BH'),
      },
      {
        code: 'OM',
        name: 'Oman',
        currency: 'OMR',
        languages: ['en', 'fr', 'it'],
        cities: GLOBAL_HUB_CITIES.filter((c) => c.market === 'OM'),
      },
      {
        code: 'IT',
        name: 'Italy',
        currency: 'EUR',
        languages: ['it', 'en', 'fr'],
        cities: SUPPORTED_CITIES.filter((c) => c.market === 'IT'),
      },
      {
        code: 'FR',
        name: 'France',
        currency: 'EUR',
        languages: ['fr', 'en', 'it'],
        cities: SUPPORTED_CITIES.filter((c) => c.market === 'FR'),
      },
      {
        code: 'GB',
        name: 'United Kingdom',
        currency: 'GBP',
        languages: ['en', 'fr', 'it'],
        cities: SUPPORTED_CITIES.filter((c) => c.market === 'GB'),
      },
    ];
  }

  getCity(slug: string): CityDescriptor | undefined {
    const key = slug.trim().toLowerCase().replace(/[_\s]+/g, '-');
    return CITY_BY_SLUG[key] ?? GLOBAL_CITY_BY_SLUG[key];
  }

  async resolveCityLocation(
    cityInput: string,
    marketHint?: string,
  ): Promise<ResolvedPlace | null> {
    const normalized = cityInput.trim();
    if (!normalized) return null;
    const slug = normalized.toLowerCase().replace(/[_\s]+/g, '-');

    const staticCity = GLOBAL_CITY_BY_SLUG[slug];
    if (staticCity) {
      return {
        slug: staticCity.slug,
        name: staticCity.nameEn,
        countryCode: staticCity.market,
        currency: staticCity.currency,
        lat: staticCity.lat,
        lon: staticCity.lon,
        primaryAirport: staticCity.primaryAirport,
        nearbyAirports: staticCity.nearbyAirports,
        relocationGuideUrl: staticCity.relocationGuideUrl,
      };
    }

    const upper = normalized.toUpperCase();
    const airportMatch = GLOBAL_AIRPORT_BY_IATA[upper] ?? AIRPORT_DIRECTORY[upper];
    if (airportMatch) {
      return {
        slug: airportMatch.citySlug,
        name: airportMatch.cityName,
        countryCode: airportMatch.countryCode,
        currency: airportMatch.currency,
        lat: airportMatch.lat,
        lon: airportMatch.lon,
        primaryAirport: airportMatch.iata,
        nearbyAirports: airportMatch.nearbyAirports,
      };
    }

    const directAirport = searchWorldwideAirports(normalized)[0];
    if (
      directAirport &&
      (directAirport.city.toLowerCase() === normalized.toLowerCase() ||
        directAirport.cityAr?.includes(normalized))
    ) {
      return {
        slug: directAirport.city.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name: directAirport.city,
        countryCode: directAirport.countryCode,
        currency: directAirport.currency,
        lat: directAirport.lat,
        lon: directAirport.lon,
        primaryAirport: directAirport.iata,
        nearbyAirports: directAirport.nearbyAirports ?? [directAirport.iata],
      };
    }

    const cacheKey = `${slug}:${marketHint ?? 'ALL'}`;
    const cached = this.placeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    try {
      const q =
        marketHint && marketHint !== 'WW'
          ? `${normalized} ${marketHint}`
          : normalized;
      const nomUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&limit=3`;
      const response = await fetch(nomUrl, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CasovaTravelPlatform/2.0 (contact@casova-app.web.app)',
        },
        signal: AbortSignal.timeout(5_500),
      });
      if (response.ok) {
        const items = (await response.json()) as Array<{
          lat?: string;
          lon?: string;
          name?: string;
          address?: { city?: string; town?: string; country_code?: string };
        }>;
        const hit = items[0];
        const lat = hit?.lat ? Number.parseFloat(hit.lat) : Number.NaN;
        const lon = hit?.lon ? Number.parseFloat(hit.lon) : Number.NaN;
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          const cc = (
            hit.address?.country_code ??
            marketHint ??
            'WW'
          ).toUpperCase();
          const nearest = nearestWorldwideAirport(lat, lon);
          const resolved: ResolvedPlace = {
            slug,
            name: hit.address?.city ?? hit.address?.town ?? hit.name ?? normalized,
            countryCode: cc,
            currency: currencyForCountry(cc),
            lat,
            lon,
            primaryAirport: nearest.iata,
            nearbyAirports: nearest.nearbyAirports ?? [nearest.iata],
          };
          this.placeCache.set(cacheKey, {
            expiresAt: Date.now() + 24 * 60 * 60_000,
            data: resolved,
          });
          return resolved;
        }
      }

      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=4`;
      const photonRes = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CasovaRelocationPlatform/2.0',
        },
        signal: AbortSignal.timeout(5_500),
      });
      if (!photonRes.ok) return null;
      const json = (await photonRes.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            name?: string;
            city?: string;
            countrycode?: string;
          };
        }>;
      };
      const feature = (json.features ?? []).find(
        (f) => f.geometry?.coordinates?.length === 2,
      );
      if (!feature?.geometry?.coordinates) return null;

      const [lon, lat] = feature.geometry.coordinates;
      const cc = (
        feature.properties?.countrycode ??
        marketHint ??
        'WW'
      ).toUpperCase();
      const resolved: ResolvedPlace = {
        slug,
        name: feature.properties?.city ?? feature.properties?.name ?? normalized,
        countryCode: cc,
        currency: currencyForCountry(cc),
        lat,
        lon,
        nearbyAirports: [],
      };
      this.placeCache.set(cacheKey, {
        expiresAt: Date.now() + 24 * 60 * 60_000,
        data: resolved,
      });
      return resolved;
    } catch {
      return null;
    }
  }

  async searchPlaces(query: string): Promise<ResolvedPlace[]> {
    const raw = query.trim();
    const q = raw.toLowerCase();
    const airportMatches = searchWorldwideAirports(raw).map<ResolvedPlace>((a) => ({
      slug: a.city.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name: `${a.city} · ${a.countryEn}`,
      countryCode: a.countryCode,
      currency: a.currency,
      lat: a.lat,
      lon: a.lon,
      primaryAirport: a.iata,
      nearbyAirports: a.nearbyAirports ?? [a.iata],
    }));

    const hubMatches = GLOBAL_HUB_CITIES.filter(
      (c) =>
        !q ||
        c.nameEn.toLowerCase().includes(q) ||
        c.slug.includes(q) ||
        c.primaryAirport.toLowerCase() === q ||
        c.nearbyAirports.some((a) => a.toLowerCase() === q) ||
        c.market.toLowerCase() === q,
    ).map<ResolvedPlace>((c) => ({
      slug: c.slug,
      name: c.nameEn,
      countryCode: c.market,
      currency: c.currency,
      lat: c.lat,
      lon: c.lon,
      primaryAirport: c.primaryAirport,
      nearbyAirports: c.nearbyAirports,
      relocationGuideUrl: c.relocationGuideUrl,
    }));

    const combined: ResolvedPlace[] = [];
    const seen = new Set<string>();
    for (const item of [...airportMatches, ...hubMatches]) {
      const key = `${item.primaryAirport ?? ''}:${item.slug}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(item);
    }

    if (!q || combined.length >= 6) {
      return combined.slice(0, 20);
    }

    const dynamic = await this.resolveCityLocation(query);
    if (
      dynamic &&
      !combined.some(
        (m) => m.name.toLowerCase() === dynamic.name.toLowerCase(),
      )
    ) {
      return [...combined, dynamic].slice(0, 20);
    }
    return combined;
  }

  async getFxRates(): Promise<FxRatesSnapshot | null> {
    if (this.fxCache && this.fxCache.expiresAt > Date.now()) {
      return this.fxCache.data;
    }

    const mergedRates: Record<string, number> = { EUR: 1 };
    let asOfDate = new Date().toISOString().slice(0, 10);
    let source = 'frankfurter_ecb';

    const [ecbRes, globalRes] = await Promise.allSettled([
      fetch(
        'https://api.frankfurter.dev/v1/latest?base=EUR&symbols=GBP,USD,CHF,TRY,CAD,AUD,JPY,SGD',
        { signal: AbortSignal.timeout(7_500) },
      ),
      fetch('https://open.er-api.com/v6/latest/EUR', {
        signal: AbortSignal.timeout(7_500),
      }),
    ]);

    if (globalRes.status === 'fulfilled' && globalRes.value.ok) {
      const gJson = (await globalRes.value.json()) as {
        rates?: Record<string, number>;
      };
      if (gJson.rates) {
        Object.assign(mergedRates, gJson.rates);
        source = 'ecb_and_open_er_api';
      }
    }

    if (ecbRes.status === 'fulfilled' && ecbRes.value.ok) {
      const json = (await ecbRes.value.json()) as {
        date?: string;
        rates?: Record<string, number>;
      };
      if (json.date) asOfDate = json.date;
      if (json.rates) {
        // Authoritative ECB rates override where available
        Object.assign(mergedRates, json.rates);
      }
    }

    if (Object.keys(mergedRates).length <= 1) {
      return this.fxCache?.data ?? null;
    }

    const snapshot: FxRatesSnapshot = {
      base: 'EUR',
      asOfDate,
      fetchedAt: new Date().toISOString(),
      rates: mergedRates,
      source,
    };
    this.fxCache = { expiresAt: Date.now() + 60 * 60_000, data: snapshot };
    return snapshot;
  }

  async convertMinor(
    amountMinor: bigint,
    fromCurrency: string,
    toCurrency: string,
  ): Promise<{ amountMinor: bigint; fxRateApplied: number } | null> {
    const from = fromCurrency.toUpperCase();
    const to = toCurrency.toUpperCase();
    if (from === to) return { amountMinor, fxRateApplied: 1 };

    const fx = await this.getFxRates();
    if (!fx) return null;

    let rate: number | undefined;
    if (from === 'EUR' && typeof fx.rates[to] === 'number') {
      rate = fx.rates[to];
    } else if (to === 'EUR' && typeof fx.rates[from] === 'number') {
      rate = 1 / fx.rates[from];
    } else if (
      typeof fx.rates[from] === 'number' &&
      typeof fx.rates[to] === 'number'
    ) {
      rate = fx.rates[to] / fx.rates[from];
    }
    if (!rate || !Number.isFinite(rate) || rate <= 0) return null;

    const converted = BigInt(Math.round(Number(amountMinor) * rate));
    return {
      amountMinor: converted,
      fxRateApplied: Math.round(rate * 10_000) / 10_000,
    };
  }

  async searchUniversities(params: {
    market?: MarketCode;
    city?: string;
    query?: string;
  }): Promise<UniversityItem[]> {
    const market =
      params.market && params.market !== 'WW' ? params.market : undefined;
    const cityFilter = params.city?.trim().toLowerCase();
    const q = params.query?.trim();
    const cacheKey = `${market ?? 'ALL'}:${cityFilter ?? ''}:${q ?? ''}`;
    const cached = this.uniCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const fallback = CURATED_UNIVERSITIES.filter((u) => {
      if (market && u.market !== market) return false;
      if (cityFilter && u.city.toLowerCase() !== cityFilter) return false;
      if (q && !u.name.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });

    try {
      const filters = [
        market ? `country_code:${market}` : 'country_code:IT|FR|GB|DE|ES|NL|EG|AE|US',
        'type:education',
      ];
      if (q) filters.push(`display_name.search:${encodeURIComponent(q)}`);
      const url = `https://api.openalex.org/institutions?filter=${filters.join(',')}&per-page=25&sort=cited_by_count:desc`;
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      if (!response.ok) return fallback;

      const json = (await response.json()) as {
        results?: Array<{
          id?: string;
          display_name?: string;
          country_code?: string;
          homepage_url?: string | null;
          geo?: {
            city?: string | null;
            latitude?: number | null;
            longitude?: number | null;
          };
        }>;
      };

      const live = (json.results ?? [])
        .filter((item) => item.display_name && item.country_code)
        .filter(
          (item) =>
            !cityFilter ||
            (item.geo?.city ?? '').toLowerCase().includes(cityFilter),
        )
        .map<UniversityItem>((item) => ({
          id: (item.id ?? item.display_name ?? '').split('/').pop() ?? 'uni',
          name: item.display_name!,
          market: item.country_code ?? 'IT',
          city: item.geo?.city ?? params.city ?? '',
          lat: item.geo?.latitude ?? null,
          lon: item.geo?.longitude ?? null,
          homepageUrl: item.homepage_url ?? null,
          source: 'openalex',
        }));

      const merged = live.length > 0 ? live : fallback;
      this.uniCache.set(cacheKey, {
        expiresAt: Date.now() + 60 * 60_000,
        data: merged,
      });
      return merged;
    } catch (error) {
      this.logger.warn(
        `OpenAlex university lookup failed: ${(error as Error).message}`,
      );
      return fallback;
    }
  }

  async getCityWeather(citySlug: string): Promise<WeatherSnapshot | null> {
    const place = await this.resolveCityLocation(citySlug);
    if (!place) return null;

    const cached = this.weatherCache.get(place.slug);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,wind_speed_10m,weather_code&daily=temperature_2m_min,temperature_2m_max&forecast_days=1&timezone=auto`;
      const response = await fetch(url, { signal: AbortSignal.timeout(4_500) });
      if (!response.ok) return cached?.data ?? null;

      const json = (await response.json()) as {
        current?: {
          temperature_2m?: number;
          wind_speed_10m?: number;
          weather_code?: number;
        };
        daily?: {
          temperature_2m_min?: number[];
          temperature_2m_max?: number[];
        };
      };

      const snapshot: WeatherSnapshot = {
        city: place.slug,
        temperatureC: json.current?.temperature_2m ?? null,
        windKmh: json.current?.wind_speed_10m ?? null,
        weatherCode: json.current?.weather_code ?? null,
        dailyMinC: json.daily?.temperature_2m_min?.[0] ?? null,
        dailyMaxC: json.daily?.temperature_2m_max?.[0] ?? null,
        fetchedAt: new Date().toISOString(),
        source: 'open_meteo',
      };
      this.weatherCache.set(place.slug, {
        expiresAt: Date.now() + 30 * 60_000,
        data: snapshot,
      });
      return snapshot;
    } catch (error) {
      this.logger.warn(`Weather lookup failed: ${(error as Error).message}`);
      return cached?.data ?? null;
    }
  }
}

function currencyForCountry(countryCode: string): string {
  const map: Record<string, string> = {
    GB: 'GBP',
    US: 'USD',
    EG: 'EGP',
    AE: 'AED',
    SA: 'SAR',
    QA: 'QAR',
    KW: 'KWD',
    BH: 'BHD',
    OM: 'OMR',
    CH: 'CHF',
    CA: 'CAD',
    JP: 'JPY',
    AU: 'AUD',
    SG: 'SGD',
    TR: 'TRY',
  };
  return map[countryCode] ?? 'EUR';
}
