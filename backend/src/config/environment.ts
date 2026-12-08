import { z } from 'zod';

const optionalText = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().trim().min(1).optional(),
);
const optionalUrl = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().url().optional(),
);
const booleanFlag = (defaultValue: boolean) =>
  z.preprocess((value) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
      if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    }
    return undefined;
  }, z.boolean().default(defaultValue));

const environmentSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_URL: optionalText,
  AUTH_ISSUER: optionalUrl,
  AUTH_AUDIENCE: optionalText,
  AUTH_JWKS_URL: optionalUrl,
  FIREBASE_PROJECT_ID: optionalText,
  CORS_ALLOWED_ORIGINS: z.string().default('*'),
  FLIGHT_PROVIDER: z.string().default('auto'),
  LODGING_PROVIDER: z.string().default('auto'),
  PAYMENT_PROVIDER: z.string().default('auto'),
  ENABLE_OPEN_DATA_SOURCES: booleanFlag(true),
  DUFFEL_API_TOKEN: optionalText,
  KIWI_TEQUILA_API_KEY: optionalText,
  TRAVELPAYOUTS_TOKEN: optionalText,
  SERPAPI_API_KEY: optionalText,
  LITEAPI_API_KEY: optionalText,
  AMADEUS_CLIENT_ID: optionalText,
  AMADEUS_CLIENT_SECRET: optionalText,
  AMADEUS_ENV: z.enum(['test', 'production']).default('test'),
  STRIPE_SECRET_KEY: optionalText,
  STRIPE_WEBHOOK_SECRET: optionalText,
  BOOKING_RETURN_BASE_URL: z.string().url().default('https://casova-app.web.app'),
  PLATFORM_FEE_BPS: z.coerce.number().int().min(0).max(1_000).default(150),
  PLATFORM_MIN_FEE_MINOR: z.coerce.number().int().min(0).default(199),
  PLATFORM_MAX_FEE_MINOR: z.coerce.number().int().min(0).optional(),
  THROTTLE_TTL_MS: z.coerce.number().int().min(1000).default(60_000),
  THROTTLE_LIMIT: z.coerce.number().int().min(1).default(120),
  REQUEST_BODY_LIMIT_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(5_242_880)
    .default(1_048_576),
});

export type BackendEnvironment = z.infer<typeof environmentSchema>;

export function validateEnvironment(
  rawEnvironment: Record<string, unknown>,
): BackendEnvironment {
  const parsed = environmentSchema.safeParse(rawEnvironment);
  if (!parsed.success) {
    const errors = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid backend configuration: ${errors}`);
  }

  const environment = parsed.data;
  if (environment.NODE_ENV === 'production' && environment.DATABASE_URL) {
    if (environment.DATABASE_URL.includes('local_dev_password_only')) {
      throw new Error(
        'The local development database password cannot be used in production.',
      );
    }
  }

  return environment;
}
