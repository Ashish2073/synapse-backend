import { z } from 'zod';

const bool = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

const secret = (name: string) =>
  z
    .string()
    .refine((v) => Buffer.byteLength(v, 'utf8') >= 32, `${name} must be at least 32 bytes`);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: z.string().min(1),
    SUPABASE_URL: z.url(),
    SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
    PUBLIC_API_ORIGIN: z.url().transform((v) => new URL(v).origin),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      ),
    TRUST_PROXY: bool.default(false),
    THROTTLE_ENABLED: bool.default(true),

    ADMIN_ACCESS_TOKEN_SECRET: secret('ADMIN_ACCESS_TOKEN_SECRET'),
    ADMIN_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
    ADMIN_JWT_ISSUER: z.string().min(1).default('synapse-api'),
    ADMIN_JWT_AUDIENCE: z.string().min(1).default('synapse-admin'),
    ADMIN_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(7),
    ADMIN_SESSION_ABSOLUTE_TTL_DAYS: z.coerce.number().int().min(1).default(30),
    ADMIN_REFRESH_COOKIE_NAME: z.string().min(1).default('synapse_admin_rt'),
    ADMIN_MAX_FAILED_LOGINS: z.coerce.number().int().min(1).default(5),
    ADMIN_LOCKOUT_MINUTES: z.coerce.number().int().min(1).default(15),

    DPOP_PROOF_MAX_AGE_SECONDS: z.coerce.number().int().min(10).max(3600).default(300),
    DPOP_CLOCK_SKEW_SECONDS: z.coerce.number().int().min(0).max(300).default(30),
    DPOP_REQUIRE_NONCE: bool.default(false),
    DPOP_NONCE_SECRET: secret('DPOP_NONCE_SECRET'),
    DPOP_NONCE_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
  })
  .refine((e) => e.ADMIN_SESSION_ABSOLUTE_TTL_DAYS >= e.ADMIN_REFRESH_TOKEN_TTL_DAYS, {
    message: 'ADMIN_SESSION_ABSOLUTE_TTL_DAYS must be >= ADMIN_REFRESH_TOKEN_TTL_DAYS',
    path: ['ADMIN_SESSION_ABSOLUTE_TTL_DAYS'],
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse({
    ...raw,
    SUPABASE_URL: raw.SUPABASE_URL ?? raw.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: raw.SUPABASE_PUBLISHABLE_KEY ?? raw.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}
