import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import type { Principal } from '../auth/principal.js';
import { Prisma } from '../generated/prisma/client.js';
import { StripePaymentAdapter } from '../integrations/payments/stripe-payment.adapter.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateFavoriteDto,
  CreateHousingInquiryDto,
  CreatePartnerListingDto,
  CreatePriceAlertDto,
  CreateServiceOrderDto,
  CreateSupportTicketDto,
  SendRoommateIntroDto,
  UpsertPlanDto,
  UpsertRoommateProfileDto,
} from './relocation.dto.js';

export interface ArrivalServiceDefinition {
  code: string;
  markets: readonly string[];
  titleEn: string;
  titleFr: string;
  titleIt: string;
  description: string;
  currency: 'EUR' | 'GBP';
  feeMinor: number;
  providerType: string;
  officialGuideUrl?: string;
}

const ARRIVAL_SERVICE_CATALOG: readonly ArrivalServiceDefinition[] = [
  {
    code: 'AIRPORT_TRANSFER',
    markets: ['GLOBAL', 'WW', 'EG', 'AE', 'SA', 'QA', 'KW', 'BH', 'OM', 'IT', 'FR', 'GB'],
    titleEn: 'Private Airport Pickup',
    titleFr: 'Transfert Aéroport Privé',
    titleIt: 'Trasferimento Privato Aeroporto',
    description:
      'Fixed-rate pickup from CAI/SPX/DXB/RUH/DOH/KWI/MCT/FCO/CDG/LHR directly to your hotel or residence.',
    currency: 'EUR',
    feeMinor: 4900,
    providerType: 'Licensed local fleet partner (scheduled on confirmation)',
  },
  {
    code: 'ESIM_EU_UK',
    markets: ['GLOBAL', 'WW', 'EG', 'AE', 'SA', 'QA', 'KW', 'BH', 'OM', 'IT', 'FR', 'GB'],
    titleEn: 'Global Arrival eSIM Data Pack (30GB)',
    titleFr: 'Pack eSIM International Arrivée (30 Go)',
    titleIt: 'eSIM Arrivo Globale (30 GB)',
    description:
      'Instant mobile data activation upon landing across Egypt, GCC, Europe, and global hubs.',
    currency: 'EUR',
    feeMinor: 1900,
    providerType: 'Digital telecom partner',
  },
  {
    code: 'CODICE_FISCALE_HELP',
    markets: ['IT'],
    titleEn: 'Italian Codice Fiscale & Residency Pack',
    titleFr: 'Pack Codice Fiscale & Résidence (IT)',
    titleIt: 'Assistenza Codice Fiscale & Permesso',
    description:
      'Document checklist, Agenzia delle Entrate appointment prep, and lease registration guidance.',
    currency: 'EUR',
    feeMinor: 2900,
    providerType: 'Casova Local Desk + Official Agenzia delle Entrate guide',
    officialGuideUrl: 'https://www.universitaly.it/en/studenti-stranieri',
  },
  {
    code: 'CAF_HOUSING_HELP',
    markets: ['FR'],
    titleEn: 'French CAF APL & Visale Application Assist',
    titleFr: 'Aide Dossier CAF APL & Garantie Visale',
    titleIt: 'Assistenza CAF APL & Visale (FR)',
    description:
      'Guided preparation for Visale guarantor and CAF monthly student rent subsidy.',
    currency: 'EUR',
    feeMinor: 2500,
    providerType: 'Casova Local Desk + Official Campus France guide',
    officialGuideUrl: 'https://www.campusfrance.org/en/student-housing-france',
  },
  {
    code: 'CLEANING',
    markets: ['GLOBAL', 'WW', 'EG', 'AE', 'SA', 'QA', 'KW', 'BH', 'OM', 'IT', 'FR', 'GB'],
    titleEn: 'Move-In Deep Clean & Bedding Kit',
    titleFr: 'Ménage d’Entrée & Kit Literie',
    titleIt: 'Pulizia Ingresso & Kit Biancheria',
    description: 'Pre-arrival room sanitization plus fresh pillow and duvet pack.',
    currency: 'EUR',
    feeMinor: 3900,
    providerType: 'Local vetted city partner',
  },
  {
    code: 'INSURANCE',
    markets: ['GLOBAL', 'WW', 'EG', 'AE', 'SA', 'QA', 'KW', 'BH', 'OM', 'IT', 'FR', 'GB'],
    titleEn: 'Travel & Student Health Coverage Info',
    titleFr: 'Assurance Voyage & Santé Étudiant',
    titleIt: 'Assicurazione Viaggio & Salute',
    description:
      'Compare travel medical, cancellation, and student tenant coverage options.',
    currency: 'EUR',
    feeMinor: 0,
    providerType: 'Guided comparison & checklist',
  },
];

@Injectable()
export class RelocationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly stripe: StripePaymentAdapter,
  ) {}

  private assertDb() {
    if (!this.prisma.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Database persistence is not configured yet.',
      });
    }
  }

  async getPlan(principal: Principal) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const plan = await this.prisma.relocationPlan.findUnique({
      where: { userId: user.id },
    });
    if (!plan) return { plan: null };
    return {
      plan: {
        market: plan.market,
        city: plan.city,
        universityId: plan.universityId,
        universityName: plan.universityName,
        arrivalDate: plan.arrivalDate?.toISOString().slice(0, 10) ?? null,
        monthlyBudgetMinor: plan.monthlyBudgetMinor?.toString() ?? null,
        currency: plan.currency,
        checklistJson: plan.checklistJson,
        notes: plan.notes,
        updatedAt: plan.updatedAt.toISOString(),
      },
    };
  }

  async upsertPlan(principal: Principal, dto: UpsertPlanDto) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const saved = await this.prisma.relocationPlan.upsert({
      where: { userId: user.id },
      update: {
        market: dto.market,
        city: dto.city,
        universityId: dto.universityId ?? null,
        universityName: dto.universityName ?? null,
        arrivalDate: dto.arrivalDate ? new Date(`${dto.arrivalDate}T00:00:00Z`) : null,
        monthlyBudgetMinor:
          dto.monthlyBudgetMinor !== undefined
            ? BigInt(dto.monthlyBudgetMinor)
            : null,
        currency: dto.currency ?? (dto.market === 'GB' ? 'GBP' : 'EUR'),
        ...(dto.checklistJson !== undefined
          ? { checklistJson: dto.checklistJson as unknown as Prisma.InputJsonValue }
          : {}),
        notes: dto.notes ?? null,
      },
      create: {
        userId: user.id,
        market: dto.market,
        city: dto.city,
        universityId: dto.universityId ?? null,
        universityName: dto.universityName ?? null,
        arrivalDate: dto.arrivalDate ? new Date(`${dto.arrivalDate}T00:00:00Z`) : null,
        monthlyBudgetMinor:
          dto.monthlyBudgetMinor !== undefined
            ? BigInt(dto.monthlyBudgetMinor)
            : null,
        currency: dto.currency ?? (dto.market === 'GB' ? 'GBP' : 'EUR'),
        checklistJson: (dto.checklistJson ?? []) as unknown as Prisma.InputJsonValue,
        notes: dto.notes ?? null,
      },
    });
    return {
      plan: {
        market: saved.market,
        city: saved.city,
        universityId: saved.universityId,
        universityName: saved.universityName,
        arrivalDate: saved.arrivalDate?.toISOString().slice(0, 10) ?? null,
        monthlyBudgetMinor: saved.monthlyBudgetMinor?.toString() ?? null,
        currency: saved.currency,
        checklistJson: saved.checklistJson,
        notes: saved.notes,
      },
    };
  }

  async listFavorites(principal: Principal) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const items = await this.prisma.favoriteOffer.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    return {
      favorites: items.map((f) => ({
        id: f.id,
        kind: f.kind,
        offerId: f.offerId,
        supplier: f.supplier,
        title: f.title,
        city: f.city,
        currency: f.currency,
        totalMinor: f.totalMinor.toString(),
        note: f.note,
        snapshot: f.snapshotJson,
        createdAt: f.createdAt.toISOString(),
      })),
    };
  }

  async saveFavorite(principal: Principal, dto: CreateFavoriteDto) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const item = await this.prisma.favoriteOffer.upsert({
      where: { userId_offerId: { userId: user.id, offerId: dto.offerId } },
      update: {
        title: dto.title,
        totalMinor: BigInt(dto.totalMinor),
        note: dto.note ?? null,
        snapshotJson: dto.snapshotJson as Prisma.InputJsonObject,
      },
      create: {
        userId: user.id,
        kind: dto.kind,
        offerId: dto.offerId,
        supplier: dto.supplier,
        title: dto.title,
        city: dto.city ?? null,
        currency: dto.currency,
        totalMinor: BigInt(dto.totalMinor),
        note: dto.note ?? null,
        snapshotJson: dto.snapshotJson as Prisma.InputJsonObject,
      },
    });
    return {
      favorite: {
        id: item.id,
        offerId: item.offerId,
        title: item.title,
        totalMinor: item.totalMinor.toString(),
      },
    };
  }

  async removeFavorite(principal: Principal, offerId: string) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    await this.prisma.favoriteOffer.deleteMany({
      where: { userId: user.id, offerId },
    });
    return { deleted: true };
  }

  async listAlerts(principal: Principal) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const items = await this.prisma.priceAlert.findMany({
      where: { userId: user.id, active: true },
      orderBy: { createdAt: 'desc' },
    });
    return {
      alerts: items.map((a) => ({
        id: a.id,
        kind: a.kind,
        market: a.market,
        origin: a.origin,
        destination: a.destination,
        city: a.city,
        departureDate: a.departureDate,
        targetMaxMinor: a.targetMaxMinor.toString(),
        currency: a.currency,
        lastCheckedMinor: a.lastCheckedMinor?.toString() ?? null,
        triggered: a.triggered,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  async createAlert(principal: Principal, dto: CreatePriceAlertDto) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const created = await this.prisma.priceAlert.create({
      data: {
        userId: user.id,
        kind: dto.kind,
        market: dto.market,
        origin: dto.origin ?? null,
        destination: dto.destination ?? null,
        city: dto.city ?? null,
        departureDate: dto.departureDate ?? null,
        targetMaxMinor: BigInt(dto.targetMaxMinor),
        currency: dto.currency,
      },
    });
    return {
      alert: {
        id: created.id,
        kind: created.kind,
        market: created.market,
        targetMaxMinor: created.targetMaxMinor.toString(),
        currency: created.currency,
      },
    };
  }

  async deleteAlert(principal: Principal, id: string) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    await this.prisma.priceAlert.updateMany({
      where: { id, userId: user.id },
      data: { active: false },
    });
    return { deleted: true };
  }

  async listInquiries(principal: Principal) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const rows = await this.prisma.housingInquiry.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    return {
      inquiries: rows.map((r) => ({
        id: r.id,
        offerId: r.offerId,
        supplier: r.supplier,
        propertyName: r.propertyName,
        city: r.city,
        checkIn: r.checkIn,
        checkOut: r.checkOut,
        guests: r.guests,
        currency: r.currency,
        estimatedTotalMinor: r.estimatedTotalMinor.toString(),
        status: r.status,
        message: r.message,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async createInquiry(principal: Principal, dto: CreateHousingInquiryDto) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const listing = await this.prisma.partnerListing.findUnique({
      where: { id: dto.offerId },
    }).catch(() => null);

    const created = await this.prisma.housingInquiry.create({
      data: {
        userId: user.id,
        listingId: listing?.id ?? null,
        offerId: dto.offerId,
        supplier: dto.supplier,
        propertyName: dto.propertyName,
        city: dto.city,
        checkIn: dto.checkIn,
        checkOut: dto.checkOut,
        guests: dto.guests,
        currency: dto.currency,
        estimatedTotalMinor: BigInt(dto.estimatedTotalMinor),
        message: dto.message ?? null,
        moveInNotes: dto.moveInNotes ?? null,
      },
    });
    return {
      inquiry: {
        id: created.id,
        propertyName: created.propertyName,
        status: created.status,
        createdAt: created.createdAt.toISOString(),
      },
    };
  }

  async createPartnerListing(principal: Principal, dto: CreatePartnerListingDto) {
    this.assertDb();
    if (!dto.nightlyRateMinor && !dto.monthlyRentMinor) {
      throw new BadRequestException({
        code: 'PRICE_REQUIRED',
        message: 'Provide either nightlyRateMinor or monthlyRentMinor.',
      });
    }
    const user = await this.auth.ensureUser(principal);
    const listing = await this.prisma.partnerListing.create({
      data: {
        partnerUserId: user.id,
        market: dto.market,
        city: dto.city,
        stayType: dto.stayType,
        title: dto.title,
        propertyType: dto.propertyType,
        area: dto.area ?? null,
        address: dto.address ?? null,
        lat: dto.lat ?? null,
        lon: dto.lon ?? null,
        currency: dto.currency,
        nightlyRateMinor:
          dto.nightlyRateMinor !== undefined
            ? BigInt(dto.nightlyRateMinor)
            : null,
        monthlyRentMinor:
          dto.monthlyRentMinor !== undefined
            ? BigInt(dto.monthlyRentMinor)
            : null,
        depositMinor: BigInt(dto.depositMinor ?? 0),
        mandatoryFeesMinor: BigInt(dto.mandatoryFeesMinor ?? 0),
        billsIncluded: dto.billsIncluded ?? false,
        cancellable: dto.cancellable ?? true,
        cancellationPolicy: dto.cancellationPolicy ?? null,
        instantBook: dto.instantBook ?? false,
        amenitiesJson: (dto.amenities ?? []) as Prisma.InputJsonArray,
        photosJson: (dto.photos ?? []) as Prisma.InputJsonArray,
        description: dto.description ?? null,
      },
    });
    return {
      listing: {
        id: listing.id,
        title: listing.title,
        market: listing.market,
        city: listing.city,
        stayType: listing.stayType,
        active: listing.active,
      },
    };
  }

  async searchRoommates(market?: string, city?: string) {
    if (!this.prisma.isConfigured()) {
      return { profiles: [] };
    }
    const rows = await this.prisma.roommateProfile.findMany({
      where: {
        active: true,
        ...(market ? { market } : {}),
        ...(city ? { city } : {}),
      },
      take: 30,
      orderBy: { updatedAt: 'desc' },
    });
    // Privacy invariant: never leak email, phone, or identitySub before mutual acceptance.
    return {
      profiles: rows.map((p) => ({
        id: p.id,
        displayAlias: p.displayAlias,
        market: p.market,
        city: p.city,
        universityName: p.universityName,
        monthlyBudgetMinor: p.monthlyBudgetMinor.toString(),
        currency: p.currency,
        moveInMonth: p.moveInMonth,
        quietHours: p.quietHours,
        cleanlinessLevel: p.cleanlinessLevel,
        smokingAllowed: p.smokingAllowed,
        petsAllowed: p.petsAllowed,
        bio: p.bio,
      })),
    };
  }

  async upsertRoommateProfile(
    principal: Principal,
    dto: UpsertRoommateProfileDto,
  ) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const saved = await this.prisma.roommateProfile.upsert({
      where: { userId: user.id },
      update: {
        displayAlias: dto.displayAlias,
        market: dto.market,
        city: dto.city,
        universityName: dto.universityName ?? null,
        monthlyBudgetMinor: BigInt(dto.monthlyBudgetMinor),
        currency: dto.currency,
        moveInMonth: dto.moveInMonth,
        quietHours: dto.quietHours,
        cleanlinessLevel: dto.cleanlinessLevel,
        smokingAllowed: dto.smokingAllowed,
        petsAllowed: dto.petsAllowed,
        bio: dto.bio ?? null,
        active: true,
      },
      create: {
        userId: user.id,
        displayAlias: dto.displayAlias,
        market: dto.market,
        city: dto.city,
        universityName: dto.universityName ?? null,
        monthlyBudgetMinor: BigInt(dto.monthlyBudgetMinor),
        currency: dto.currency,
        moveInMonth: dto.moveInMonth,
        quietHours: dto.quietHours,
        cleanlinessLevel: dto.cleanlinessLevel,
        smokingAllowed: dto.smokingAllowed,
        petsAllowed: dto.petsAllowed,
        bio: dto.bio ?? null,
      },
    });
    return {
      profile: {
        id: saved.id,
        displayAlias: saved.displayAlias,
        city: saved.city,
      },
    };
  }

  async sendRoommateIntro(principal: Principal, dto: SendRoommateIntroDto) {
    this.assertDb();
    const sender = await this.auth.ensureUser(principal);
    const targetProfile = await this.prisma.roommateProfile.findUnique({
      where: { id: dto.receiverProfileId },
    });
    if (!targetProfile || targetProfile.userId === sender.id) {
      throw new NotFoundException({ code: 'ROOMMATE_PROFILE_NOT_FOUND' });
    }
    const req = await this.prisma.roommateIntroRequest.upsert({
      where: {
        senderId_receiverId: {
          senderId: sender.id,
          receiverId: targetProfile.userId,
        },
      },
      update: { message: dto.message },
      create: {
        senderId: sender.id,
        receiverId: targetProfile.userId,
        message: dto.message,
      },
    });
    return { intro: { id: req.id, status: req.status } };
  }

  listServiceCatalog(market?: string) {
    const filtered = market
      ? ARRIVAL_SERVICE_CATALOG.filter(
          (s) => s.markets.includes('GLOBAL') || s.markets.includes(market),
        )
      : ARRIVAL_SERVICE_CATALOG;
    return { services: filtered };
  }

  async listServiceOrders(principal: Principal) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const rows = await this.prisma.arrivalServiceOrder.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
    return {
      orders: rows.map((o) => ({
        bookingReference: o.bookingReference,
        serviceCode: o.serviceCode,
        market: o.market,
        city: o.city,
        scheduledDate: o.scheduledDate,
        currency: o.currency,
        totalMinor: o.totalMinor.toString(),
        status: o.status,
        paymentStatus: o.paymentStatus,
        checkoutUrl: o.paymentStatus === 'PAID' ? null : o.checkoutUrl,
        createdAt: o.createdAt.toISOString(),
      })),
    };
  }

  async createServiceOrder(principal: Principal, dto: CreateServiceOrderDto) {
    this.assertDb();
    const def = ARRIVAL_SERVICE_CATALOG.find(
      (s) => s.code === dto.serviceCode && s.markets.includes(dto.market),
    );
    if (!def) {
      throw new BadRequestException({ code: 'SERVICE_UNAVAILABLE_IN_MARKET' });
    }
    const user = await this.auth.ensureUser(principal);
    const ref = `SRV-${randomBytes(4).toString('hex').toUpperCase()}`;

    let stripeCheckoutSessionId: string | null = null;
    let checkoutUrl: string | null = null;
    let paymentStatus = def.feeMinor === 0 ? 'NOT_REQUIRED' : 'UNPAID';
    let orderStatus = 'REQUESTED';

    if (def.feeMinor > 0 && this.stripe.isEnabled()) {
      const session = await this.stripe.createCheckoutSession(
        {
          bookingReference: ref,
          productTitle: `Casova Arrival: ${def.titleEn} (${dto.city})`,
          amountMinor: BigInt(def.feeMinor),
          currency: def.currency,
          idempotencyKey: `srv_${ref}`,
          customerEmail: user.email,
          manualCapture: false,
          kind: 'service',
        },
        AbortSignal.timeout(10_000),
      );
      stripeCheckoutSessionId = session.sessionId;
      checkoutUrl = session.checkoutUrl;
      paymentStatus = 'REQUIRES_ACTION';
      orderStatus = 'AWAITING_PAYMENT';
    }

    const order = await this.prisma.arrivalServiceOrder.create({
      data: {
        userId: user.id,
        bookingReference: ref,
        serviceCode: dto.serviceCode,
        market: dto.market,
        city: dto.city,
        scheduledDate: dto.scheduledDate,
        currency: def.currency,
        totalMinor: BigInt(def.feeMinor),
        status: orderStatus,
        paymentStatus,
        stripeCheckoutSessionId,
        checkoutUrl,
        detailsJson: { notes: dto.notes ?? null } as Prisma.InputJsonObject,
      },
    });
    return {
      order: {
        bookingReference: order.bookingReference,
        serviceCode: order.serviceCode,
        status: order.status,
        paymentStatus: order.paymentStatus,
        checkoutUrl: order.checkoutUrl,
        totalMinor: order.totalMinor.toString(),
        currency: order.currency,
      },
    };
  }

  async syncServiceOrderPayment(principal: Principal, bookingReference: string) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const order = await this.prisma.arrivalServiceOrder.findFirst({
      where: { bookingReference, userId: user.id },
    });
    if (!order) {
      throw new NotFoundException({ code: 'SERVICE_ORDER_NOT_FOUND' });
    }
    if (
      order.stripeCheckoutSessionId &&
      order.paymentStatus !== 'PAID' &&
      this.stripe.isEnabled()
    ) {
      const verified = await this.stripe.retrieveCheckoutSession(
        order.stripeCheckoutSessionId,
        AbortSignal.timeout(10_000),
      );
      if (
        verified.paymentStatus === 'CAPTURED' ||
        verified.paymentStatus === 'AUTHORIZED'
      ) {
        const updated = await this.prisma.arrivalServiceOrder.update({
          where: { id: order.id },
          data: { paymentStatus: 'PAID', status: 'CONFIRMED' },
        });
        return {
          order: {
            bookingReference: updated.bookingReference,
            serviceCode: updated.serviceCode,
            status: updated.status,
            paymentStatus: updated.paymentStatus,
            checkoutUrl: null,
            totalMinor: updated.totalMinor.toString(),
            currency: updated.currency,
          },
        };
      }
    }
    return {
      order: {
        bookingReference: order.bookingReference,
        serviceCode: order.serviceCode,
        status: order.status,
        paymentStatus: order.paymentStatus,
        checkoutUrl: order.paymentStatus === 'PAID' ? null : order.checkoutUrl,
        totalMinor: order.totalMinor.toString(),
        currency: order.currency,
      },
    };
  }

  async listSupportTickets(principal: Principal) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const tickets = await this.prisma.supportTicket.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: 'desc' },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    return { tickets };
  }

  async createSupportTicket(
    principal: Principal,
    dto: CreateSupportTicketDto,
  ) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const ticket = await this.prisma.supportTicket.create({
      data: {
        userId: user.id,
        subject: dto.subject,
        market: dto.market,
        bookingReference: dto.bookingReference ?? null,
        messages: {
          create: [
            { senderRole: 'USER', body: dto.message },
            {
              senderRole: 'SYSTEM',
              body: 'Ticket received by Casova Support Desk. Local language assistance (EN/FR/IT) is assigned.',
            },
          ],
        },
      },
      include: { messages: true },
    });
    return { ticket };
  }

  async replySupportTicket(
    principal: Principal,
    ticketId: string,
    body: string,
  ) {
    this.assertDb();
    const user = await this.auth.ensureUser(principal);
    const ticket = await this.prisma.supportTicket.findFirst({
      where: { id: ticketId, userId: user.id },
    });
    if (!ticket) {
      throw new NotFoundException({ code: 'SUPPORT_TICKET_NOT_FOUND' });
    }
    const msg = await this.prisma.supportMessage.create({
      data: {
        ticketId: ticket.id,
        senderRole: 'USER',
        body,
      },
    });
    return { message: msg };
  }
}
