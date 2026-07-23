import * as Joi from 'joi';

/**
 * Single source of truth for required/optional environment variables.
 * Modules not yet built (uploads, ai, payments) keep their vars optional
 * here — tighten to `.required()` in the same PR that builds the module
 * depending on them. `auth` (Phase 1) requires Google OAuth, the frontend
 * redirect URL, and SMTP — no longer optional.
 */
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().port().default(3000),

  DATABASE_URL: Joi.string().uri().required(),

  REDIS_URL: Joi.string().uri().required(),

  RABBITMQ_URL: Joi.string().uri().required(),

  JWT_ACCESS_SECRET: Joi.string().min(16).required(),
  JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_SECRET: Joi.string().min(16).required(),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('30d'),

  CORS_ORIGIN: Joi.string().required(),

  // Frontend origin the auth module redirects browsers back to after the
  // Google OAuth callback (see auth module's oauth-exchange flow).
  FRONTEND_URL: Joi.string().uri().required(),

  SWAGGER_ENABLED: Joi.boolean().default(true),

  GOOGLE_CLIENT_ID: Joi.string().required(),
  GOOGLE_CLIENT_SECRET: Joi.string().required(),
  GOOGLE_CALLBACK_URL: Joi.string().uri().required(),

  // SMTP transactional email — owned directly by `auth` (verification +
  // password reset emails), independent of the `notifications` module
  // (Phase 11), which has no dependency edge to/from auth in
  // dependency-graph.md. SMTP_USER/PASSWORD are optional to support
  // unauthenticated local relays (e.g. a dev mailcatcher).
  SMTP_HOST: Joi.string().required(),
  SMTP_PORT: Joi.number().port().required(),
  SMTP_SECURE: Joi.boolean().default(false),
  SMTP_USER: Joi.string().allow('').optional(),
  SMTP_PASSWORD: Joi.string().allow('').optional(),
  SMTP_FROM: Joi.string().required(),

  // S3 (upload storage) isn't needed until `uploads` (Phase 6) implements
  // presigned-URL issuance, so these stay optional for now.
  AWS_REGION: Joi.string().allow('').optional(),
  AWS_ACCESS_KEY_ID: Joi.string().allow('').optional(),
  AWS_SECRET_ACCESS_KEY: Joi.string().allow('').optional(),
  AWS_S3_BUCKET: Joi.string().allow('').optional(),

  // CloudFront (asset delivery) is required starting Phase 5: `lessons`'
  // `GET /lessons/:id` signs playback URLs for a lesson's assets. This
  // signing capability is placed in `lessons` only as an interim measure —
  // dependency-graph.md's intended owner is `uploads` (Phase 6), which will
  // export it and `lessons` will switch to importing it then.
  CLOUDFRONT_DOMAIN: Joi.string().required(),
  CLOUDFRONT_KEY_PAIR_ID: Joi.string().required(),
  CLOUDFRONT_PRIVATE_KEY: Joi.string().required(),

  OPENAI_API_KEY: Joi.string().allow('').optional(),

  STRIPE_SECRET_KEY: Joi.string().allow('').optional(),
  STRIPE_WEBHOOK_SECRET: Joi.string().allow('').optional(),
});
