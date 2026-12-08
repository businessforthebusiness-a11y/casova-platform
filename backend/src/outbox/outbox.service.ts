import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type Prisma as PrismaTypes,
} from '../generated/prisma/client.js';

export interface OutboxMessage {
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  availableAt?: Date;
}

@Injectable()
export class OutboxService {
  async enqueue(
    transaction: Prisma.TransactionClient,
    message: OutboxMessage,
  ): Promise<string> {
    const event = await transaction.outboxEvent.create({
      data: {
        eventType: message.eventType,
        aggregateType: message.aggregateType,
        aggregateId: message.aggregateId,
        payload: toJson(message.payload),
        availableAt: message.availableAt,
      },
      select: { id: true },
    });
    return event.id;
  }
}

function toJson(value: Record<string, unknown>): PrismaTypes.InputJsonObject {
  const parsed = JSON.parse(JSON.stringify(value)) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TypeError('Outbox payload must be a JSON object.');
  }
  return parsed as PrismaTypes.InputJsonObject;
}
