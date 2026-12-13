import { z } from 'zod'

const environmentSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DEMO_REGISTRATION_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  ALLOW_UNVERIFIED_REGISTRATION: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  PAYMONGO_SECRET_KEY: z.string()
    .refine((value) => value.startsWith('sk_test_'), 'PAYMONGO_SECRET_KEY must be a PayMongo test key')
    .optional(),
  PAYMONGO_WEBHOOK_SECRET: z.string().min(1).optional(),
  APP_BASE_URL: z.string().url().default('http://localhost:5173'),
  BREVO_SMTP_USER: z.string().min(1).optional(),
  BREVO_SMTP_KEY: z.string().min(1).optional(),
  BREVO_FROM_EMAIL: z.string().email().optional(),
  VAPID_PUBLIC_KEY: z.string().min(1).optional(),
  VAPID_PRIVATE_KEY: z.string().min(1).optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@wevone.local'),
})

const parsedEnvironment = environmentSchema.safeParse(process.env)

if (!parsedEnvironment.success) {
  throw new Error(`Invalid environment configuration: ${parsedEnvironment.error.issues.map((issue) => issue.path.join('.') + ' ' + issue.message).join('; ')}`)
}

export const config = parsedEnvironment.data
export const authCookieName = 'wevone_session'
export const authCookieMaxAge = 8 * 60 * 60 * 1000
