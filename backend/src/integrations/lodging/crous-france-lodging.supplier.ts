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
import { decimalToMinorUnits, plusMinutesIso } from '../money-utils.js';

interface CrousRecord {
  id: number;
  title?: string;
  short_desc?: string;
  zone?: string;
  infos?: string;
  services?: string;
  address?: string;
  mail?: string;
  phone?: string;
  interneturl?: string;
  bookingurl?: string;
  virtualvisiturl?: string;
  photo?: string;
  house_services?: string;
  geocalisation?: { lat?: number; lon?: number };
}

export interface ParsedCrousRoomOption {
  label: string;
  monthlyRentMinor: bigint;
  depositMinor?: bigint;
}

export function parseCrousPricingFromInfos(infos?: string): {
  rooms: ParsedCrousRoomOption[];
  depositMinor?: bigint;
  billsIncluded: boolean;
} {
  if (!infos) return { rooms: [], billsIncluded: false };

  const text = infos.replace(/\u00a0/g, ' ');
  const depositMatch = /d[ée]p[ôo]t\s+de\s+garantie\s*[:-]?\s*(\d+(?:[.,]\s*\d{1,2})?)\s*€/i.exec(
    text,
  );
  const defaultDeposit = depositMatch
    ? decimalToMinorUnits(depositMatch[1].replace(/\s+/g, ''))
    : undefined;

  const rooms: ParsedCrousRoomOption[] = [];
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const clean = line.trim();
    if (!clean || /d[ée]p[ôo]t|parking|loyer/i.test(clean)) continue;
    const priceMatch = /(\d+(?:[.,]\d{1,2})?)\s*€/.exec(clean);
    if (!priceMatch) continue;
    const rentMinor = decimalToMinorUnits(priceMatch[1]);
    if (rentMinor <= 0n || rentMinor > 300_000n) continue;
    const label = clean.replace(priceMatch[0], '').replace(/[-–:]+$/, '').trim();
    rooms.push({
      label: label || 'Student unit',
      monthlyRentMinor: rentMinor,
      depositMinor: defaultDeposit,
    });
  }

  const billsIncluded =
    /charges\s*\(?.*?(internet|électricité|eau).*?\)?\s*(?:sont\s+)?comprises|toutes?\s+charges\s+comprises|\bTCC\b/i.test(
      text,
    );

  return { rooms, depositMinor: defaultDeposit, billsIncluded };
}

export function parseHouseServices(raw?: string): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { house_service?: string[] };
    return Array.isArray(parsed.house_service)
      ? parsed.house_service.slice(0, 10)
      : [];
  } catch {
    return [];
  }
}

@Injectable()
export class CrousFranceLodgingSupplier implements LodgingSupplierPort {
  readonly id = 'crous_france_official';
  private readonly logger = new Logger(CrousFranceLodgingSupplier.name);
  private readonly cache = new Map<
    string,
    { expiresAt: number; records: CrousRecord[] }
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
    if (command.market !== 'FR') return [];
    if (command.stayType === 'SHORT_STAY') return [];

    const city = GLOBAL_CITY_BY_SLUG[command.city.trim().toLowerCase()];
    if (!city?.crousQuery) return [];

    const records = await this.fetchCityRecords(city.crousQuery, signal);
    const now = new Date();
    const nights = Math.max(
      1,
      Math.round(
        (Date.parse(`${command.checkOut}T00:00:00Z`) -
          Date.parse(`${command.checkIn}T00:00:00Z`)) /
          86_400_000,
      ),
    );
    const months = Math.max(1, Math.round((nights / 30) * 10) / 10);

    const offers: NormalizedStayOffer[] = [];
    for (const record of records) {
      if (!record.title) continue;
      const parsed = parseCrousPricingFromInfos(record.infos);
      const amenities = parseHouseServices(record.house_services);
      const lat = record.geocalisation?.lat;
      const lon = record.geocalisation?.lon;
      const distCenter =
        lat !== undefined && lon !== undefined
          ? haversineKm(lat, lon, city.lat, city.lon)
          : undefined;
      const distUni =
        lat !== undefined &&
        lon !== undefined &&
        command.universityLat !== undefined &&
        command.universityLon !== undefined
          ? haversineKm(lat, lon, command.universityLat, command.universityLon)
          : undefined;

      const roomsToEmit =
        parsed.rooms.length > 0
          ? parsed.rooms.slice(0, 2)
          : [{ label: record.short_desc || 'CROUS Residence', monthlyRentMinor: 0n }];

      for (const [idx, room] of roomsToEmit.entries()) {
        const hasRent = room.monthlyRentMinor > 0n;
        const periodBaseMinor = hasRent
          ? BigInt(Math.round(Number(room.monthlyRentMinor) * months))
          : 0n;
        const depositMinor = room.depositMinor ?? parsed.depositMinor ?? 0n;
        const upfrontMoveInMinor = hasRent
          ? room.monthlyRentMinor + depositMinor
          : undefined;

        offers.push({
          supplier: this.id,
          supplierOfferId: `crous_${record.id}_${idx}`,
          sourceKind: 'OPEN_GOVERNMENT',
          bookingMode: 'EXTERNAL_OFFICIAL_PORTAL',
          pricingAvailable: hasRent,
          externalUrl:
            record.bookingurl ??
            record.interneturl ??
            'https://trouverunlogement.lescrous.fr/',
          checkedAt: now.toISOString(),
          expiresAt: plusMinutesIso(now, 120),
          supplierBaseMinor: periodBaseMinor,
          currency: 'EUR',
          mandatoryFeesMinor: 0n,
          depositMinor: depositMinor > 0n ? depositMinor : undefined,
          monthlyRentMinor: hasRent ? room.monthlyRentMinor : undefined,
          upfrontMoveInMinor,
          propertyName: record.title,
          propertyType: 'STUDENT_RESIDENCE',
          area: record.zone ?? city.nameEn,
          address: record.address,
          lat,
          lon,
          distanceToCenterKm: distCenter,
          distanceToUniversityKm: distUni,
          rating: 8.1,
          billsIncluded: parsed.billsIncluded,
          cancellationPolicy:
            'Official French CROUS public student housing portal terms',
          cancellable: true,
          roomDescription: room.label,
          amenities,
          photos:
            record.photo && /\.(jpg|jpeg|png|webp)$/i.test(record.photo)
              ? [record.photo]
              : undefined,
          contactPhone: record.phone,
          contactEmail: record.mail,
          cancellationTerms: {
            officialPortal:
              record.bookingurl ?? 'https://trouverunlogement.lescrous.fr/',
            virtualVisitUrl: record.virtualvisiturl ?? null,
            depositMinor: depositMinor.toString(),
          },
          displaySnapshot: {
            sourceLabel: 'CROUS Official France (MESR Open Data)',
            shortDesc: record.short_desc ?? null,
            servicesText: record.services ?? null,
          },
        });
      }
    }

    return offers;
  }

  private async fetchCityRecords(
    zoneQuery: string,
    signal: AbortSignal,
  ): Promise<CrousRecord[]> {
    const cached = this.cache.get(zoneQuery);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.records;
    }

    const encoded = encodeURIComponent(`search(zone,"${zoneQuery}")`);
    const url = `https://data.enseignementsup-recherche.gouv.fr/api/explore/v2.1/catalog/datasets/fr_crous_logement_france_entiere/records?where=${encoded}&limit=25`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!response.ok) {
      this.logger.warn(`CROUS API HTTP ${response.status}`);
      throw new Error(`CROUS_HTTP_${response.status}`);
    }
    const json = (await response.json()) as { results?: CrousRecord[] };
    const records = json.results ?? [];
    this.cache.set(zoneQuery, {
      expiresAt: Date.now() + 30 * 60_000,
      records,
    });
    return records;
  }

  reprice(): Promise<NormalizedStayOffer> {
    return Promise.reject(
      new Error('CROUS residences are reserved through lescrous.fr.'),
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
