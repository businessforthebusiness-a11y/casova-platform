import { BadRequestException } from '@nestjs/common';

export interface QuoteMoneyParts {
  supplierBaseMinor: bigint;
  mandatoryFeesMinor: bigint;
  selectedExtrasMinor: bigint;
  platformFeeMinor: bigint;
  totalMinor: bigint;
  currency: string;
}

export function assertQuoteMoney(parts: QuoteMoneyParts): void {
  const components = [
    parts.supplierBaseMinor,
    parts.mandatoryFeesMinor,
    parts.selectedExtrasMinor,
    parts.platformFeeMinor,
  ];
  if (components.some((amount) => amount < 0n) || parts.totalMinor <= 0n) {
    throw new BadRequestException({
      code: 'INVALID_QUOTE_AMOUNT',
      message:
        'Quote amounts must be non-negative and the payable total must be positive.',
    });
  }
  if (
    components.reduce((sum, amount) => sum + amount, 0n) !== parts.totalMinor
  ) {
    throw new BadRequestException({
      code: 'QUOTE_TOTAL_MISMATCH',
      message: 'The quote total does not match its price components.',
    });
  }
  if (!/^[A-Z]{3}$/.test(parts.currency)) {
    throw new BadRequestException({
      code: 'INVALID_CURRENCY',
      message: 'Currency must use a three-letter uppercase currency code.',
    });
  }
}
