import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import cookieParser from 'cookie-parser';
// eslint-disable-next-line @typescript-eslint/no-require-imports -- see main.ts: passport's CJS singleton export does not survive ESM-interop imports here.
import passport = require('passport');
import { randomUUID } from 'node:crypto';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import type { LoggerService } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/config/app-config.service';
import { HttpExceptionFilter } from '../src/filters/http-exception.filter';
import {
  IMailerService,
  MAILER_SERVICE,
  SendMailInput,
} from '../src/modules/auth/infrastructure/external/mailer/mailer.interface';

/** Captures outbound emails instead of hitting real SMTP, so tests can pull the raw token out of the link. */
class FakeMailerService implements IMailerService {
  public readonly sent: SendMailInput[] = [];

  sendMail(input: SendMailInput): Promise<void> {
    this.sent.push(input);
    return Promise.resolve();
  }

  latestTokenFor(subjectContains: string): string {
    const email = [...this.sent]
      .reverse()
      .find((mail) => mail.subject.includes(subjectContains));
    if (!email) {
      throw new Error(
        `No captured email with subject containing "${subjectContains}"`,
      );
    }
    const match = /token=([a-f0-9]+)/.exec(email.text);
    if (!match) {
      throw new Error('No token found in captured email body');
    }
    return match[1];
  }
}

interface UserResponseBody {
  id: string;
  email: string;
  role: string;
  isEmailVerified: boolean;
  passwordHash?: string;
}

interface AuthResponseBody {
  accessToken: string;
  user: UserResponseBody;
}

interface MessageResponseBody {
  message: string;
}

function extractRefreshCookie(setCookieHeader: string[] | undefined): string {
  const cookie = setCookieHeader?.find((c) => c.startsWith('refresh_token='));
  if (!cookie) {
    throw new Error('refresh_token cookie not present in response');
  }
  return cookie.split(';')[0];
}

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let fakeMailer: FakeMailerService;

  beforeAll(async () => {
    fakeMailer = new FakeMailerService();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MAILER_SERVICE)
      .useValue(fakeMailer)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['health/live', 'health/ready'] });
    app.use(cookieParser());
    app.use(passport.initialize());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    const logger = app.get<LoggerService>(WINSTON_MODULE_NEST_PROVIDER);
    const appConfig = app.get(AppConfigService);
    app.useGlobalFilters(
      new HttpExceptionFilter(logger, appConfig.isProduction),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const email = `e2e-${randomUUID()}@example.com`;
  const password = 'Sup3rSecret!';
  const newPassword = 'Ev3nMoreSecret!';

  it('rejects registration payloads with unknown fields (global ValidationPipe wired)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email,
        password,
        firstName: 'Ada',
        lastName: 'Lovelace',
        role: 'ADMIN', // not whitelisted on RegisterDto
      })
      .expect(400);
  });

  it('registers a new STUDENT and never leaks passwordHash', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password, firstName: 'Ada', lastName: 'Lovelace' })
      .expect(201);

    const body = res.body as { user: UserResponseBody };
    expect(body.user.email).toBe(email);
    expect(body.user.role).toBe('STUDENT');
    expect(body.user.isEmailVerified).toBe(false);
    expect(body.user.passwordHash).toBeUndefined();
  });

  it('rejects a duplicate registration with 409', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password, firstName: 'Ada', lastName: 'Lovelace' })
      .expect(409);
  });

  it('rejects login before the password matches', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'wrong-password' })
      .expect(401);
  });

  it('rejects an invalid/garbage email verification token', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ token: 'not-a-real-token' })
      .expect(400);
  });

  it('verifies the email with the token from the captured verification email', async () => {
    const token = fakeMailer.latestTokenFor('Verify your');

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ token })
      .expect(200);

    // Re-using the now-consumed token must fail.
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ token })
      .expect(400);
  });

  it('logs in successfully and returns an access token + refresh cookie', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    const body = res.body as AuthResponseBody;
    expect(body.accessToken).toEqual(expect.any(String));
    expect(body.user.isEmailVerified).toBe(true);
    expect(extractRefreshCookie(res.headers['set-cookie'])).toBeTruthy();
  });

  describe('refresh rotation and replay detection', () => {
    it('rotates the refresh token, then revokes the whole family if the old (rotated-out) token is replayed — and the newly-rotated token stops working too', async () => {
      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(200);
      const originalCookie = extractRefreshCookie(
        loginRes.headers['set-cookie'],
      );

      const firstRefreshRes = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', originalCookie)
        .expect(200);
      const rotatedCookie = extractRefreshCookie(
        firstRefreshRes.headers['set-cookie'],
      );
      expect(rotatedCookie).not.toBe(originalCookie);

      // Replay of the already-rotated-out original token => theft signal.
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', originalCookie)
        .expect(401);

      // The entire family — including the token that replaced it — must
      // now be revoked too (module-checklist.md's auth exit criterion).
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', rotatedCookie)
        .expect(401);
    });

    it('rejects /auth/refresh with no cookie at all', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .expect(401);
    });
  });

  describe('logout / logout-all', () => {
    it('logout revokes only the current device family', async () => {
      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(200);
      const accessToken = (loginRes.body as AuthResponseBody).accessToken;
      const refreshCookie = extractRefreshCookie(
        loginRes.headers['set-cookie'],
      );

      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Cookie', refreshCookie)
        .expect(200);

      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', refreshCookie)
        .expect(401);
    });

    it('logout-all revokes every device family for the user', async () => {
      const loginA = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(200);
      const loginB = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(200);

      const accessTokenA = (loginA.body as AuthResponseBody).accessToken;
      const cookieA = extractRefreshCookie(loginA.headers['set-cookie']);
      const cookieB = extractRefreshCookie(loginB.headers['set-cookie']);

      await request(app.getHttpServer())
        .post('/api/v1/auth/logout-all')
        .set('Authorization', `Bearer ${accessTokenA}`)
        .expect(200);

      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookieA)
        .expect(401);
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookieB)
        .expect(401);
    });

    it('requires authentication to call logout', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .expect(401);
    });
  });

  describe('password reset', () => {
    it('always returns a generic message for forgot-password, whether or not the email exists', async () => {
      const known = await request(app.getHttpServer())
        .post('/api/v1/auth/forgot-password')
        .send({ email })
        .expect(200);
      const unknown = await request(app.getHttpServer())
        .post('/api/v1/auth/forgot-password')
        .send({ email: `nobody-${randomUUID()}@example.com` })
        .expect(200);

      expect((known.body as MessageResponseBody).message).toBe(
        (unknown.body as MessageResponseBody).message,
      );
    });

    it('resets the password with a valid token and revokes all prior sessions', async () => {
      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(200);
      const priorSessionCookie = extractRefreshCookie(
        loginRes.headers['set-cookie'],
      );

      const token = fakeMailer.latestTokenFor('Reset your');

      await request(app.getHttpServer())
        .post('/api/v1/auth/reset-password')
        .send({ token, newPassword })
        .expect(200);

      // Re-using the now-consumed reset token must fail.
      await request(app.getHttpServer())
        .post('/api/v1/auth/reset-password')
        .send({ token, newPassword })
        .expect(400);

      // Every session predating the reset is revoked.
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', priorSessionCookie)
        .expect(401);

      // Old password no longer works; new password does.
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(401);
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: newPassword })
        .expect(200);
    });
  });

  describe('resend-verification', () => {
    it('returns the generic message and does not re-send once already verified', async () => {
      const sentBefore = fakeMailer.sent.length;

      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/resend-verification')
        .send({ email })
        .expect(200);

      expect((res.body as MessageResponseBody).message).toEqual(
        expect.any(String),
      );
      expect(fakeMailer.sent.length).toBe(sentBefore);
    });
  });
});
