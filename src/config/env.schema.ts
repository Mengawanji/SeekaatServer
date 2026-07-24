import * as Joi from 'joi';

/**
 * Single source of truth for required/optional environment variables.
 * Modules not yet built keep their vars optional here — tighten to
 * `.required()` in the same PR that builds the module depending on them.
 * `auth` (Phase 1) requires Google OAuth, the frontend redirect URL, and
 * SMTP; `uploads` (Phase 6) requires AWS/CloudFront; `payments` (Phase 8)
 * requires Stripe; `ai` (Phase 10) requires OpenAI — none optional anymore.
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

  // S3 (upload storage) is required starting Phase 6: `uploads` issues
  // presigned PUT URLs and its transcode worker reads/writes objects.
  AWS_REGION: Joi.string().required(),
  AWS_ACCESS_KEY_ID: Joi.string().required(),
  AWS_SECRET_ACCESS_KEY: Joi.string().required(),
  AWS_S3_BUCKET: Joi.string().required(),
  // LocalStack/dev-only S3 endpoint override (e.g. http://localhost:4566).
  // Left unset in production so the AWS SDK talks to real S3.
  AWS_S3_ENDPOINT: Joi.string().uri().allow('').optional(),

  // CloudFront (asset delivery), owned by `uploads` (Phase 6), which
  // exports the signing capability for `lessons`' `GET /lessons/:id` to use.
  CLOUDFRONT_DOMAIN: Joi.string().required(),
  CLOUDFRONT_KEY_PAIR_ID: Joi.string().required(),
  CLOUDFRONT_PRIVATE_KEY: Joi.string().required(),

  // Bounded exponential-backoff retry for the transcode worker
  // (architecture.md §7). Defaults are sane for production; integration
  // tests override them to keep the deliberate-failure/DLQ test fast.
  TRANSCODE_MAX_ATTEMPTS: Joi.number().integer().min(1).default(3),
  TRANSCODE_RETRY_BASE_DELAY_MS: Joi.number().integer().min(1).default(2000),

  // Stripe (checkout + refunds), owned by `payments` (Phase 8) — required
  // starting this phase, matching the "tighten to .required() in the same PR
  // that builds the module depending on them" convention above.
  STRIPE_SECRET_KEY: Joi.string().required(),
  STRIPE_WEBHOOK_SECRET: Joi.string().required(),

  // OpenAI (embeddings + chat completion), owned by `ai` (Phase 10) —
  // required starting this phase. `OPENAI_EMBEDDING_MODEL` is deliberately
  // NOT configurable here: `KnowledgeChunk.embedding` is a fixed
  // `halfvec(3072)` column (database-schema.md §1), coupled to
  // `text-embedding-3-large`'s exact output dimensionality — swapping models
  // via env var would silently corrupt the vector index, so it's hardcoded
  // in `modules/ai/ai.constants.ts` instead. The chat completion model has
  // no such coupling and is safe to override per environment.
  OPENAI_API_KEY: Joi.string().required(),
  OPENAI_CHAT_MODEL: Joi.string().default('gpt-4o-mini'),

  // Bounded exponential-backoff retry for the embedding worker (same
  // TTL+DLX pattern as TRANSCODE_MAX_ATTEMPTS/RETRY_BASE_DELAY_MS above),
  // shared across all three of `ai`'s RabbitMQ consumers
  // (`jobs/embedding-worker/`).
  EMBEDDING_MAX_ATTEMPTS: Joi.number().integer().min(1).default(3),
  EMBEDDING_RETRY_BASE_DELAY_MS: Joi.number().integer().min(1).default(2000),

  // Bounded exponential-backoff retry for `notifications`' (Phase 11) seven
  // event consumers (same TTL+DLX pattern as TRANSCODE_*/EMBEDDING_* above).
  // Each consumer's DB write + email send + WebSocket push is wrapped by
  // this bounded retry so a transient SMTP/Redis/DB blip doesn't lose a
  // notification outright before falling back to the shared DLQ.
  NOTIFICATIONS_MAX_ATTEMPTS: Joi.number().integer().min(1).default(3),
  NOTIFICATIONS_RETRY_BASE_DELAY_MS: Joi.number()
    .integer()
    .min(1)
    .default(2000),
});
