import * as Joi from 'joi';

/**
 * Single source of truth for required/optional environment variables.
 * Modules not yet built (uploads, ai, payments, auth's Google OAuth) keep
 * their vars optional here — tighten to `.required()` in the same PR that
 * builds the module depending on them.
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

  SWAGGER_ENABLED: Joi.boolean().default(true),

  GOOGLE_CLIENT_ID: Joi.string().allow('').optional(),
  GOOGLE_CLIENT_SECRET: Joi.string().allow('').optional(),
  GOOGLE_CALLBACK_URL: Joi.string().allow('').optional(),

  AWS_REGION: Joi.string().allow('').optional(),
  AWS_ACCESS_KEY_ID: Joi.string().allow('').optional(),
  AWS_SECRET_ACCESS_KEY: Joi.string().allow('').optional(),
  AWS_S3_BUCKET: Joi.string().allow('').optional(),
  CLOUDFRONT_DOMAIN: Joi.string().allow('').optional(),
  CLOUDFRONT_KEY_PAIR_ID: Joi.string().allow('').optional(),
  CLOUDFRONT_PRIVATE_KEY: Joi.string().allow('').optional(),

  OPENAI_API_KEY: Joi.string().allow('').optional(),

  STRIPE_SECRET_KEY: Joi.string().allow('').optional(),
  STRIPE_WEBHOOK_SECRET: Joi.string().allow('').optional(),
});
