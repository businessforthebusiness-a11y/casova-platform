import { createHash } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface IdempotentCommandResult {
  statusCode: number;
  body: Record<string, unknown>;
}

export interface IdempotentCommand<T extends IdempotentCommandResult> {
  identitySubject: string;
  idempotencyKey: string;
  operation: string;
  request: unknown;
  userId?: string;
  execute: (transaction: Prisma.TransactionClient) => Promise<T>;
}

export type IdempotentResult<T extends IdempotentCommandResult> = T & {
  replayed: boolean;
};

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  async execute<T extends IdempotentCommandResult>(
    command: IdempotentCommand<T>,
  ): Promise<IdempotentResult<T>> {
    if (!/^[A-Za-z0-9._:-]{16,128}$/.test(command.idempotencyKey)) {
      throw new ConflictException({
        code: 'INVALID_IDEMPOTENCY_KEY',
        message: 'A 16 to 128 character random idempotency key is required.',
      });
    }
    if (!/^[a-z][a-z0-9_.:-]{2,159}$/.test(command.operation)) {
      throw new ConflictException({
        code: 'INVALID_IDEMPOTENCY_OPERATION',
        message: 'The idempotency operation name is invalid.',
      });
    }

    const scope = sha256(`identity\u0000${command.identitySubject}`);
    const keyHash = sha256(command.idempotencyKey);
    const requestHash = sha256(canonicalJson(command.request));
    const recordKey = {
      scope_operation_keyHash: { scope, operation: command.operation, keyHash },
    };

    return this.prisma.$transaction(async (transaction) => {
      const inserted = await transaction.idempotencyRecord.createMany({
        data: {
          userId: command.userId,
          scope,
          operation: command.operation,
          keyHash,
          requestHash,
          status: 'PROCESSING',
          expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
        },
        skipDuplicates: true,
      });

      const record = await transaction.idempotencyRecord.findUnique({
        where: recordKey,
      });
      if (!record) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_RECORD_UNAVAILABLE',
          message:
            'The request could not be safely reserved. Retry with the same key.',
        });
      }
      if (record.requestHash !== requestHash) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_REUSED',
          message:
            'This idempotency key was already used for a different request.',
        });
      }

      if (inserted.count === 0) {
        if (record.expiresAt <= new Date()) {
          throw new ConflictException({
            code: 'IDEMPOTENCY_KEY_EXPIRED',
            message:
              'This key is outside its replay window. Read the booking by its reference before starting another attempt.',
          });
        }
        if (
          record.status === 'COMPLETED' &&
          record.responseCode &&
          record.responseBody
        ) {
          if (
            typeof record.responseBody !== 'object' ||
            Array.isArray(record.responseBody)
          ) {
            throw new ConflictException({
              code: 'IDEMPOTENCY_RESPONSE_INVALID',
              message: 'The saved response requires operational review.',
            });
          }
          return {
            statusCode: record.responseCode,
            body: record.responseBody as Record<string, unknown>,
            replayed: true,
          } as IdempotentResult<T>;
        }
        throw new ConflictException({
          code:
            record.status === 'UNKNOWN'
              ? 'IDEMPOTENCY_OUTCOME_UNKNOWN'
              : 'REQUEST_IN_PROGRESS',
          message:
            record.status === 'UNKNOWN'
              ? 'The previous outcome must be reconciled before retrying.'
              : 'The previous request is still being processed.',
        });
      }

      // This callback must contain database writes only. External calls belong in the outbox worker.
      const result = await command.execute(transaction);
      if (
        !Number.isInteger(result.statusCode) ||
        result.statusCode < 200 ||
        result.statusCode > 599
      ) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_RESPONSE_INVALID',
          message: 'The command returned an invalid HTTP status.',
        });
      }

      const responseBody = asJsonObject(result.body);
      await transaction.idempotencyRecord.update({
        where: { id: record.id },
        data: {
          status: 'COMPLETED',
          responseCode: result.statusCode,
          responseBody,
          completedAt: new Date(),
        },
      });

      return { ...result, replayed: false };
    });
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function canonicalJson(value: unknown): string {
  const normalized = normalizeJsonValue(value);
  const serialized = JSON.stringify(normalized);
  if (!serialized) {
    throw new ConflictException({
      code: 'IDEMPOTENCY_REQUEST_INVALID',
      message: 'The request body cannot be fingerprinted.',
    });
  }
  return serialized;
}

function normalizeJsonValue(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value))
    return value.map((item) => normalizeJsonValue(item) ?? null);
  if (typeof value === 'object') {
    if (value instanceof Date) return value.toISOString();
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new ConflictException({
        code: 'IDEMPOTENCY_REQUEST_INVALID',
        message: 'The request body must contain plain JSON values.',
      });
    }
    const objectValue = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(objectValue)
        .sort()
        .filter((key) => objectValue[key] !== undefined)
        .map((key) => [key, normalizeJsonValue(objectValue[key])]),
    );
  }
  throw new ConflictException({
    code: 'IDEMPOTENCY_REQUEST_INVALID',
    message: 'The request body contains a value that cannot be fingerprinted.',
  });
}

function asJsonObject(value: Record<string, unknown>): Prisma.InputJsonObject {
  const parsed = JSON.parse(JSON.stringify(value)) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ConflictException({
      code: 'IDEMPOTENCY_RESPONSE_INVALID',
      message: 'Only JSON object responses can be saved for replay.',
    });
  }
  return parsed as Prisma.InputJsonObject;
}
