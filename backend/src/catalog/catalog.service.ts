import { Injectable, Logger } from '@nestjs/common';
import {
  CITY_BY_SLUG,
  SUPPORTED_CITIES,
  type CityDescriptor,
  type MarketCode,
} from './market-catalog.js';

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

  listMarkets() {
    return [
      {
        code: 'IT',
        currency: 'EUR',
        languages: ['it', 'en', 'fr'],
        cities: SUPPORTED_CITIES.filter((c) => c.market === 'IT'),
      },
      {
        code: 'FR',
        currency: 'EUR',
        languages: ['fr', 'en', 'it'],
        cities: SUPPORTED_CITIES.filter((c) => c.market === 'FR'),
      },
      {
        code: 'GB',
        currency: 'GBP',
        languages: ['en', 'fr', 'it'],
        cities: SUPPORTED_CITIES.filter((c) => c.market === 'GB'),
      },
    ];
  }

  getCity(slug: string): CityDescriptor | undefined {
    return CITY_BY_SLUG[slug.toLowerCase()];
  }

  async getFxRates(): Promise<FxRatesSnapshot | null> {
    if (this.fxCache && this.fxCache.expiresAt > Date.now()) {
      return this.fxCache.data;
    }

    try {
      const response = await fetch(
        'https://api.frankfurter.dev/v1/latest?base=EUR&symbols=GBP,USD',
        { signal: AbortSignal.timeout(5_000) },
      );
      if (!response.ok) return this.fxCache?.data ?? null;
      const json = (await response.json()) as {
        base?: string;
        date?: string;
        rates?: Record<string, number>;
      };
      if (!json.rates || typeof json.rates.GBP !== 'number') {
        return this.fxCache?.data ?? null;
      }

      const snapshot: FxRatesSnapshot = {
        base: json.base ?? 'EUR',
        asOfDate: json.date ?? new Date().toISOString().slice(0, 10),
        fetchedAt: new Date().toISOString(),
        rates: json.rates,
        source: 'frankfurter_ecb',
      };
      this.fxCache = { expiresAt: Date.now() + 30 * 60_000, data: snapshot };
      return snapshot;
    } catch (error) {
      this.logger.warn(`FX lookup failed: ${(error as Error).message}`);
      return this.fxCache?.data ?? null;
    }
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
    const market = params.market;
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
        `country_code:${market ?? 'IT|FR|GB'}`,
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
          market: (item.country_code as MarketCode) ?? 'IT',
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
      this.logger.warn(`OpenAlex university lookup failed: ${(error as Error).message}`);
      return fallback;
    }
  }

  async getCityWeather(citySlug: string): Promise<WeatherSnapshot | null> {
    const city = this.getCity(citySlug);
    if (!city) return null;

    const cached = this.weatherCache.get(city.slug);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,wind_speed_10m,weather_code&daily=temperature_2m_min,temperature_2m_max&forecast_days=1&timezone=auto`;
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
        city: city.slug,
        temperatureC: json.current?.temperature_2m ?? null,
        windKmh: json.current?.wind_speed_10m ?? null,
        weatherCode: json.current?.weather_code ?? null,
        dailyMinC: json.daily?.temperature_2m_min?.[0] ?? null,
        dailyMaxC: json.daily?.temperature_2m_max?.[0] ?? null,
        fetchedAt: new Date().toISOString(),
        source: 'open_meteo',
      };
      this.weatherCache.set(city.slug, {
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
