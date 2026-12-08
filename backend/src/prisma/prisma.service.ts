import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { BackendEnvironment } from '../config/environment.js';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private readonly environment: BackendEnvironment['NODE_ENV'];
  private readonly databaseConfigured: boolean;

  constructor(config: ConfigService<BackendEnvironment, true>) {
    const rawUrl = config.get('DATABASE_URL', { infer: true });
    const configured = Boolean(rawUrl && rawUrl.trim().length > 0);
    const connectionString =
      rawUrl && rawUrl.trim().length > 0
        ? rawUrl
        : 'postgresql://relocation_app:local_dev_password_only@localhost:5433/relocation?schema=public';
    const adapter = new PrismaPg({
      connectionString,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      max: process.env.VERCEL ? 5 : 10,
    });
    super({ adapter });
    this.environment = config.get<BackendEnvironment['NODE_ENV']>('NODE_ENV');
    this.databaseConfigured = configured;
  }

  isConfigured(): boolean {
    return this.databaseConfigured;
  }

  async onModuleInit(): Promise<void> {
    if (this.environment === 'production' && this.databaseConfigured) {
      try {
        await this.$connect();
      } catch (error) {
        this.logger.warn(
          `Database deferred connection warning: ${(error as Error).message}`,
        );
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect().catch(() => {});
  }
}
