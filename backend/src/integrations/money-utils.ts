export function decimalToMinorUnits(value: string | number): bigint {
  const text = typeof value === 'number' ? value.toFixed(2) : value.trim();
  const normalized = text.replace(',', '.');
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(normalized);
  if (!match) {
    throw new Error(`Invalid decimal money value: ${value}`);
  }
  const sign = match[1] === '-' ? -1n : 1n;
  const whole = BigInt(match[2]);
  const fracRaw = (match[3] ?? '').slice(0, 2).padEnd(2, '0');
  const frac = BigInt(fracRaw || '0');
  return sign * (whole * 100n + frac);
}

export function parseIsoDurationMinutes(isoDuration?: string): number | undefined {
  if (!isoDuration) return undefined;
  const match = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?$/i.exec(
    isoDuration.trim(),
  );
  if (!match) return undefined;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const mins = Number(match[3] ?? 0);
  const total = days * 1440 + hours * 60 + mins;
  return total > 0 ? total : undefined;
}

export function plusMinutesIso(from: Date, minutes: number): string {
  return new Date(from.getTime() + minutes * 60_000).toISOString();
}
