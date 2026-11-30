import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

/** An optional string where "" counts as "not set" (handy for .env files). */
const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^\d+[smhd]$/, 'Use a value like 15m, 12h or 7d')
    .default('7d'),
  CLIENT_ORIGIN: optional,
  /** Set automatically by Render to the service's public URL. */
  RENDER_EXTERNAL_URL: optional,
  /** Express "trust proxy" setting: number of proxy hops, or a name like "loopback". */
  TRUST_PROXY: z.string().default('loopback'),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().max(10).default(5),

  // Google sign-in (optional: the button is hidden when unset)
  GOOGLE_CLIENT_ID: optional,

  // Email (SMTP). Required in production; in development codes are printed to the console instead.
  SMTP_HOST: optional,
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: optional,
  SMTP_PASS: optional,
  EMAIL_FROM: optional,

  // Cloudinary for uploads (recommended in production: most free hosts wipe the local disk)
  CLOUDINARY_URL: optional,
});

function fail(messages: string[]): never {
  console.error('❌ Invalid environment configuration:');
  for (const message of messages) console.error(`   - ${message}`);
  console.error('   See server/.env.example and the README.');
  process.exit(1);
}

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  fail(parsed.error.issues.map((issue) => `${issue.path.map(String).join('.')}: ${issue.message}`));
}

const data = parsed.data;
const smtpConfigured = Boolean(data.SMTP_HOST && data.SMTP_USER && data.SMTP_PASS && data.EMAIL_FROM);

if (data.NODE_ENV === 'production' && !smtpConfigured) {
  fail(['SMTP_HOST, SMTP_USER, SMTP_PASS and EMAIL_FROM are required in production (verification emails).']);
}
if (data.CLOUDINARY_URL && !data.CLOUDINARY_URL.startsWith('cloudinary://')) {
  fail(['CLOUDINARY_URL must look like cloudinary://<api_key>:<api_secret>@<cloud_name>']);
}

function parseTrustProxy(value: string): boolean | number | string {
  if (/^\d+$/.test(value)) return Number(value);
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

const clientOrigin = data.CLIENT_ORIGIN ?? data.RENDER_EXTERNAL_URL ?? 'http://localhost:5173';

export const env = {
  ...data,
  APP_NAME: 'LinkUp',
  CLIENT_ORIGINS: clientOrigin
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean),
  TRUST_PROXY: parseTrustProxy(data.TRUST_PROXY),
  MAX_FILE_SIZE_BYTES: data.MAX_FILE_SIZE_MB * 1024 * 1024,
  SMTP_CONFIGURED: smtpConfigured,
};
