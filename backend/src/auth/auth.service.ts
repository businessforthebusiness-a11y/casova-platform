import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Principal } from './principal.js';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  private assertDb() {
    if (!this.prisma.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Database persistence is not configured yet.',
      });
    }
  }

  async ensureUser(principal: Principal) {
    this.assertDb();
    return this.prisma.user.upsert({
      where: { identitySub: principal.subject },
      update: {
        ...(principal.email ? { email: principal.email } : {}),
        ...(principal.name ? { displayName: principal.name } : {}),
      },
      create: {
        identitySub: principal.subject,
        email: principal.email ?? null,
        displayName: principal.name ?? null,
      },
    });
  }

  async getProfile(principal: Principal) {
    const user = await this.ensureUser(principal);
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      phone: user.phone,
      locale: user.locale,
      homeMarket: user.homeMarket,
      preferredCurrency: user.preferredCurrency,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async updateProfile(
    principal: Principal,
    input: {
      displayName?: string;
      phone?: string;
      locale?: 'en' | 'fr' | 'it';
      homeMarket?: 'IT' | 'FR' | 'GB';
      preferredCurrency?: 'EUR' | 'GBP';
      fcmToken?: string;
    },
  ) {
    const user = await this.ensureUser(principal);
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        ...(input.displayName !== undefined
          ? { displayName: input.displayName }
          : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.locale !== undefined ? { locale: input.locale } : {}),
        ...(input.homeMarket !== undefined
          ? { homeMarket: input.homeMarket }
          : {}),
        ...(input.preferredCurrency !== undefined
          ? { preferredCurrency: input.preferredCurrency }
          : {}),
        ...(input.fcmToken !== undefined ? { fcmToken: input.fcmToken } : {}),
      },
    });
    return {
      id: updated.id,
      email: updated.email,
      displayName: updated.displayName,
      phone: updated.phone,
      locale: updated.locale,
      homeMarket: updated.homeMarket,
      preferredCurrency: updated.preferredCurrency,
      role: updated.role,
    };
  }

  async getDashboard(principal: Principal) {
    const user = await this.ensureUser(principal);
    const [
      plan,
      favoritesCount,
      alertsCount,
      bookingsCount,
      inquiriesCount,
      serviceOrdersCount,
      supportTicketsCount,
    ] = await Promise.all([
      this.prisma.relocationPlan.findUnique({ where: { userId: user.id } }),
      this.prisma.favoriteOffer.count({ where: { userId: user.id } }),
      this.prisma.priceAlert.count({ where: { userId: user.id, active: true } }),
      this.prisma.booking.count({ where: { userId: user.id } }),
      this.prisma.housingInquiry.count({ where: { userId: user.id } }),
      this.prisma.arrivalServiceOrder.count({ where: { userId: user.id } }),
      this.prisma.supportTicket.count({ where: { userId: user.id } }),
    ]);

    return {
      profile: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        phone: user.phone,
        locale: user.locale,
        homeMarket: user.homeMarket,
        preferredCurrency: user.preferredCurrency,
        role: user.role,
        createdAt: user.createdAt.toISOString(),
      },
      plan: plan
        ? {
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
          }
        : null,
      counts: {
        favorites: favoritesCount,
        alerts: alertsCount,
        bookings: bookingsCount,
        inquiries: inquiriesCount,
        serviceOrders: serviceOrdersCount,
        supportTickets: supportTicketsCount,
      },
    };
  }

  async exportPersonalData(principal: Principal) {
    const user = await this.ensureUser(principal);
    const [plan, favorites, alerts, inquiries, bookings, tickets] =
      await Promise.all([
        this.prisma.relocationPlan.findUnique({ where: { userId: user.id } }),
        this.prisma.favoriteOffer.findMany({ where: { userId: user.id } }),
        this.prisma.priceAlert.findMany({ where: { userId: user.id } }),
        this.prisma.housingInquiry.findMany({ where: { userId: user.id } }),
        this.prisma.booking.findMany({
          where: { userId: user.id },
          select: {
            publicReference: true,
            productType: true,
            bookingStatus: true,
            currency: true,
            totalMinor: true,
            createdAt: true,
          },
        }),
        this.prisma.supportTicket.findMany({
          where: { userId: user.id },
          include: { messages: true },
        }),
      ]);

    return {
      exportedAt: new Date().toISOString(),
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        locale: user.locale,
        homeMarket: user.homeMarket,
        preferredCurrency: user.preferredCurrency,
      },
      relocationPlan: plan
        ? {
            ...plan,
            monthlyBudgetMinor: plan.monthlyBudgetMinor?.toString() ?? null,
          }
        : null,
      favorites: favorites.map((f) => ({
        ...f,
        totalMinor: f.totalMinor.toString(),
      })),
      priceAlerts: alerts.map((a) => ({
        ...a,
        targetMaxMinor: a.targetMaxMinor.toString(),
        lastCheckedMinor: a.lastCheckedMinor?.toString() ?? null,
      })),
      housingInquiries: inquiries.map((i) => ({
        ...i,
        estimatedTotalMinor: i.estimatedTotalMinor.toString(),
      })),
      bookings: bookings.map((b) => ({
        ...b,
        totalMinor: b.totalMinor.toString(),
      })),
      supportTickets: tickets,
    };
  }
}
