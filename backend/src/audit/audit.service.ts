import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type Prisma as PrismaTypes,
} from '../generated/prisma/client.js';

export interface AuditEventInput {
  actorType: 'USER' | 'SYSTEM' | 'ADMIN' | 'SUPPORT';
  userId?: string;
  action: string;
  targetType: string;
  targetId?: string;
  correlationId: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  async append(
    transaction: Prisma.TransactionClient,
    event: AuditEventInput,
  ): Promise<void> {
    await transaction.auditEvent.create({
      data: {
        actorType: event.actorType,
        userId: event.userId,
        action: event.action,
        targetType: event.targetType,
        targetId: event.targetId,
        correlationId: event.correlationId,
        metadata: event.metadata ? toJson(event.metadata) : Prisma.JsonNull,
      },
    });
  }
}

function toJson(value: Record<string, unknown>): PrismaTypes.InputJsonObject {
  const parsed = JSON.parse(JSON.stringify(value)) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TypeError('Audit metadata must be a JSON object.');
  }
  return parsed as PrismaTypes.InputJsonObject;
}
