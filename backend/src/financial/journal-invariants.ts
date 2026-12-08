import { BadRequestException } from '@nestjs/common';

export interface JournalTransfer {
  debitAccountCode: string;
  creditAccountCode: string;
  amountMinor: bigint;
  currency: string;
}

export function assertJournalTransfer(transfer: JournalTransfer): void {
  if (transfer.amountMinor <= 0n) {
    throw new BadRequestException({
      code: 'INVALID_JOURNAL_AMOUNT',
      message:
        'A journal transfer must have a positive amount in minor currency units.',
    });
  }
  if (!/^[A-Z]{3}$/.test(transfer.currency)) {
    throw new BadRequestException({
      code: 'INVALID_CURRENCY',
      message: 'Currency must use an uppercase three-letter ISO code.',
    });
  }
  if (
    !/^[a-z][a-z0-9_.-]{1,79}$/.test(transfer.debitAccountCode) ||
    !/^[a-z][a-z0-9_.-]{1,79}$/.test(transfer.creditAccountCode) ||
    transfer.debitAccountCode === transfer.creditAccountCode
  ) {
    throw new BadRequestException({
      code: 'INVALID_JOURNAL_ACCOUNTS',
      message:
        'A balanced journal transfer requires two distinct valid account codes.',
    });
  }
}
