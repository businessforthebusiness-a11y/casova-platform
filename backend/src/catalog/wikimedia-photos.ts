import { haversineKm } from './market-catalog.js';

export interface GeoPhotoPoint {
  readonly title: string;
  readonly url: string;
  readonly lat: number;
  readonly lon: number;
}

const PHOTO_CACHE = new Map<
  string,
  { expiresAt: number; photos: GeoPhotoPoint[] }
>();

const BAD_IMAGE_PATTERN =
  /(\.svg($|\?)|flag_of_|locator_map|location_map|coat_of_arms|emblem_of_|logo|icon|symbol|seal_of_|map_of_)/i;

/**
 * Fetches geo-located landmark and hotel thumbnails near a city center using Wikipedia GeoSearch.
 * Cached for 6 hours per ~1km tile to keep outbound calls minimal.
 */
export async function fetchWikipediaGeoPhotos(
  lat: number,
  lon: number,
  parentSignal?: AbortSignal,
): Promise<GeoPhotoPoint[]> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
  const cacheKey = `${lat.toFixed(2)}:${lon.toFixed(2)}`;
  const cached = PHOTO_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.photos;
  }

  const url =
    `https://en.wikipedia.org/w/api.php?action=query&generator=geosearch` +
    `&ggscoord=${lat.toFixed(4)}|${lon.toFixed(4)}` +
    `&ggsradius=10000&ggslimit=24&prop=pageimages|coordinates&pithumbsize=640&format=json`;

  try {
    const timeoutSignal = AbortSignal.timeout(4_500);
    const signal = parentSignal
      ? AbortSignal.any([parentSignal, timeoutSignal])
      : timeoutSignal;
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'CasovaTravelPlatform/2.0 (https://casova-app.web.app)',
      },
      signal,
    });
    if (!response.ok) return cached?.photos ?? [];

    const json = (await response.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            thumbnail?: { source?: string };
            coordinates?: Array<{ lat?: number; lon?: number }>;
          }
        >;
      };
    };

    const points: GeoPhotoPoint[] = [];
    for (const page of Object.values(json.query?.pages ?? {})) {
      const thumbUrl = page.thumbnail?.source;
      const coord = page.coordinates?.[0];
      if (!thumbUrl || BAD_IMAGE_PATTERN.test(thumbUrl)) continue;
      if (
        coord?.lat === undefined ||
        coord?.lon === undefined ||
        !Number.isFinite(coord.lat) ||
        !Number.isFinite(coord.lon)
      ) {
        continue;
      }
      points.push({
        title: page.title ?? '',
        url: thumbUrl,
        lat: coord.lat,
        lon: coord.lon,
      });
    }

    if (PHOTO_CACHE.size > 250) {
      const oldestKey = PHOTO_CACHE.keys().next().value;
      if (oldestKey) PHOTO_CACHE.delete(oldestKey);
    }
    PHOTO_CACHE.set(cacheKey, {
      expiresAt: Date.now() + 6 * 60 * 60_000,
      photos: points,
    });
    return points;
  } catch {
    return cached?.photos ?? [];
  }
}

/**
 * Selects the closest or best title-matched geo photo, falling back to rotating city landmark photography.
 */
export function matchBestGeoPhoto(
  photos: readonly GeoPhotoPoint[],
  propertyName: string,
  lat?: number,
  lon?: number,
  fallbackIndex = 0,
): string | undefined {
  if (photos.length === 0) return undefined;

  const words = propertyName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 5 && !['hotel', 'hostel', 'resort', 'suites', 'cairo', 'dubai'].includes(w));

  if (words.length > 0) {
    const titleHit = photos.find((p) => {
      const t = p.title.toLowerCase();
      return words.some((w) => t.includes(w));
    });
    if (titleHit) return titleHit.url;
  }

  if (lat !== undefined && lon !== undefined && Number.isFinite(lat) && Number.isFinite(lon)) {
    let closest: GeoPhotoPoint | null = null;
    let minDist = 1.2;
    for (const p of photos) {
      const d = haversineKm(lat, lon, p.lat, p.lon);
      if (d < minDist) {
        minDist = d;
        closest = p;
      }
    }
    if (closest) return closest.url;
  }

  return photos[Math.abs(fallbackIndex) % photos.length]?.url;
}
