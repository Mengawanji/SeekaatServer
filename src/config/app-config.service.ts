import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Typed wrapper around @nestjs/config's ConfigService. No other module should
 * inject ConfigService or read process.env directly (coding-standards.md §7) —
 * inject AppConfigService instead so every env access is typed and centralized.
 */
@Injectable()
export class AppConfigService {
  constructor(private readonly configService: ConfigService) {}

  private getOrThrow<T = string>(key: string): T {
    const value = this.configService.get<T>(key);
    if (value === undefined || value === null) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
    return value;
  }

  get nodeEnv(): 'development' | 'test' | 'production' {
    return this.getOrThrow('NODE_ENV');
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  get port(): number {
    return this.getOrThrow<number>('PORT');
  }

  get databaseUrl(): string {
    return this.getOrThrow('DATABASE_URL');
  }

  get redisUrl(): string {
    return this.getOrThrow('REDIS_URL');
  }

  get rabbitmqUrl(): string {
    return this.getOrThrow('RABBITMQ_URL');
  }

  get jwt() {
    return {
      accessSecret: this.getOrThrow('JWT_ACCESS_SECRET'),
      accessExpiresIn: this.getOrThrow('JWT_ACCESS_EXPIRES_IN'),
      refreshSecret: this.getOrThrow('JWT_REFRESH_SECRET'),
      refreshExpiresIn: this.getOrThrow('JWT_REFRESH_EXPIRES_IN'),
    };
  }

  get corsOrigins(): string[] {
    return this.getOrThrow<string>('CORS_ORIGIN')
      .split(',')
      .map((origin) => origin.trim());
  }

  get swaggerEnabled(): boolean {
    return this.getOrThrow<boolean>('SWAGGER_ENABLED');
  }

  get frontendUrl(): string {
    return this.getOrThrow('FRONTEND_URL');
  }

  get google() {
    return {
      clientId: this.getOrThrow<string>('GOOGLE_CLIENT_ID'),
      clientSecret: this.getOrThrow<string>('GOOGLE_CLIENT_SECRET'),
      callbackUrl: this.getOrThrow<string>('GOOGLE_CALLBACK_URL'),
    };
  }

  get smtp() {
    return {
      host: this.getOrThrow<string>('SMTP_HOST'),
      port: this.getOrThrow<number>('SMTP_PORT'),
      secure: this.getOrThrow<boolean>('SMTP_SECURE'),
      user: this.configService.get<string>('SMTP_USER', ''),
      password: this.configService.get<string>('SMTP_PASSWORD', ''),
      from: this.getOrThrow<string>('SMTP_FROM'),
    };
  }

  get aws() {
    return {
      region: this.getOrThrow<string>('AWS_REGION'),
      accessKeyId: this.getOrThrow<string>('AWS_ACCESS_KEY_ID'),
      secretAccessKey: this.getOrThrow<string>('AWS_SECRET_ACCESS_KEY'),
      s3Bucket: this.getOrThrow<string>('AWS_S3_BUCKET'),
      // LocalStack override for dev/test only — empty means "use real AWS".
      s3Endpoint: this.configService.get<string>('AWS_S3_ENDPOINT', ''),
      cloudFrontDomain: this.getOrThrow<string>('CLOUDFRONT_DOMAIN'),
      cloudFrontKeyPairId: this.getOrThrow<string>('CLOUDFRONT_KEY_PAIR_ID'),
      cloudFrontPrivateKey: this.getOrThrow<string>('CLOUDFRONT_PRIVATE_KEY'),
    };
  }

  get transcode() {
    return {
      maxAttempts: this.getOrThrow<number>('TRANSCODE_MAX_ATTEMPTS'),
      retryBaseDelayMs: this.getOrThrow<number>(
        'TRANSCODE_RETRY_BASE_DELAY_MS',
      ),
    };
  }

  get stripe() {
    return {
      secretKey: this.getOrThrow<string>('STRIPE_SECRET_KEY'),
      webhookSecret: this.getOrThrow<string>('STRIPE_WEBHOOK_SECRET'),
    };
  }

  get openai() {
    return {
      apiKey: this.getOrThrow<string>('OPENAI_API_KEY'),
      chatModel: this.getOrThrow<string>('OPENAI_CHAT_MODEL'),
    };
  }

  get embedding() {
    return {
      maxAttempts: this.getOrThrow<number>('EMBEDDING_MAX_ATTEMPTS'),
      retryBaseDelayMs: this.getOrThrow<number>(
        'EMBEDDING_RETRY_BASE_DELAY_MS',
      ),
    };
  }

  get notifications() {
    return {
      maxAttempts: this.getOrThrow<number>('NOTIFICATIONS_MAX_ATTEMPTS'),
      retryBaseDelayMs: this.getOrThrow<number>(
        'NOTIFICATIONS_RETRY_BASE_DELAY_MS',
      ),
    };
  }
}
