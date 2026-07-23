import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { App } from 'supertest/types';
import cookieParser from 'cookie-parser';
// eslint-disable-next-line @typescript-eslint/no-require-imports -- see src/main.ts: passport's CJS singleton export does not survive ESM-interop imports here.
import passport = require('passport');
import { randomUUID } from 'node:crypto';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import type { LoggerService } from '@nestjs/common';
import { AuditAction, Role } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/config/app-config.service';
import { HttpExceptionFilter } from '../src/filters/http-exception.filter';
import { PrismaService } from '../src/database/prisma/prisma.service';
import {
  IMailerService,
  MAILER_SERVICE,
  SendMailInput,
} from '../src/modules/auth/infrastructure/external/mailer/mailer.interface';

/** Avoids real SMTP connection attempts (slow/failing in the test env) — this suite doesn't need to read email contents. */
class NoopMailerService implements IMailerService {
  sendMail(_input: SendMailInput): Promise<void> {
    return Promise.resolve();
  }
}

interface UserResponseBody {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  isSuspended: boolean;
  passwordHash?: string;
}

interface ListUsersResponseBody {
  data: UserResponseBody[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface AuthResponseBody {
  accessToken: string;
  user: UserResponseBody;
}

interface MessageResponseBody {
  message: string;
}

describe('Users (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MAILER_SERVICE)
      .useValue(new NoopMailerService())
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

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  const studentEmail = `e2e-student-${randomUUID()}@example.com`;
  const studentPassword = 'Sup3rSecret!';
  let studentId: string;
  let studentAccessToken: string;

  /** No self-serve admin creation exists yet — admins are seeded directly, as they would be in production. */
  async function seedAdmin(): Promise<{ id: string; accessToken: string }> {
    const admin = await prisma.user.create({
      data: {
        email: `e2e-admin-${randomUUID()}@example.com`,
        firstName: 'Admin',
        lastName: 'User',
        role: Role.ADMIN,
        isEmailVerified: true,
        passwordHash: null,
      },
    });
    const accessToken = jwtService.sign({
      sub: admin.id,
      email: admin.email,
      role: Role.ADMIN,
    });
    return { id: admin.id, accessToken };
  }

  beforeAll(async () => {
    const registerRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: studentEmail,
        password: studentPassword,
        firstName: 'Ada',
        lastName: 'Lovelace',
      })
      .expect(201);
    studentId = (registerRes.body as { user: UserResponseBody }).user.id;

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: studentEmail, password: studentPassword })
      .expect(200);
    studentAccessToken = (loginRes.body as AuthResponseBody).accessToken;
  });

  it('rejects unauthenticated access to /users/me', async () => {
    await request(app.getHttpServer()).get('/api/v1/users/me').expect(401);
  });

  it("returns the caller's own profile", async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${studentAccessToken}`)
      .expect(200);

    const body = res.body as UserResponseBody;
    expect(body.id).toBe(studentId);
    expect(body.email).toBe(studentEmail);
    expect(body.passwordHash).toBeUndefined();
  });

  describe('PATCH /users/me', () => {
    it('updates allowed profile fields', async () => {
      const res = await request(app.getHttpServer())
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ firstName: 'Grace' })
        .expect(200);

      expect((res.body as UserResponseBody).firstName).toBe('Grace');
    });

    it('rejects attempts to set role or email (whitelist/forbidNonWhitelisted)', async () => {
      await request(app.getHttpServer())
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ role: 'ADMIN' })
        .expect(400);

      await request(app.getHttpServer())
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ email: 'new-email@example.com' })
        .expect(400);
    });
  });

  describe('PATCH /users/me/password', () => {
    it('rejects an incorrect current password', async () => {
      await request(app.getHttpServer())
        .patch('/api/v1/users/me/password')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({ currentPassword: 'wrong', newPassword: 'AnotherPass123' })
        .expect(401);
    });

    it('changes the password when the current password is correct, and the new password logs in', async () => {
      await request(app.getHttpServer())
        .patch('/api/v1/users/me/password')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .send({
          currentPassword: studentPassword,
          newPassword: 'AnotherPass123',
        })
        .expect(200);

      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: studentEmail, password: studentPassword })
        .expect(401);
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: studentEmail, password: 'AnotherPass123' })
        .expect(200);
    });
  });

  describe('RolesGuard enforcement on admin-only routes (exit criterion)', () => {
    it('blocks a STUDENT from listing users', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/users')
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .expect(403);
    });

    it('blocks a STUDENT from suspending another user', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/users/${studentId}/suspend`)
        .set('Authorization', `Bearer ${studentAccessToken}`)
        .expect(403);
    });

    it('allows an ADMIN to list real seeded users, with filters', async () => {
      const { accessToken: adminToken } = await seedAdmin();

      const res = await request(app.getHttpServer())
        .get('/api/v1/users')
        .query({ search: studentEmail })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as ListUsersResponseBody;
      expect(body.data.some((u) => u.id === studentId)).toBe(true);
      expect(body.meta.total).toBeGreaterThanOrEqual(1);
    });
  });

  describe('suspend / reinstate', () => {
    it('returns 404 for a non-existent target user', async () => {
      const { accessToken: adminToken } = await seedAdmin();
      await request(app.getHttpServer())
        .patch(`/api/v1/users/${randomUUID()}/suspend`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
    });

    it('suspends a user, writes an AuditLog row, and blocks their login until reinstated', async () => {
      const { id: adminId, accessToken: adminToken } = await seedAdmin();

      const suspendRes = await request(app.getHttpServer())
        .patch(`/api/v1/users/${studentId}/suspend`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect((suspendRes.body as UserResponseBody).isSuspended).toBe(true);

      const auditRow = await prisma.auditLog.findFirst({
        where: {
          action: AuditAction.USER_SUSPENDED,
          targetId: studentId,
          actorId: adminId,
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(auditRow).not.toBeNull();

      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: studentEmail, password: 'AnotherPass123' })
        .expect(403);
      expect((loginRes.body as MessageResponseBody).message).toContain(
        'suspended',
      );

      const reinstateRes = await request(app.getHttpServer())
        .patch(`/api/v1/users/${studentId}/reinstate`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect((reinstateRes.body as UserResponseBody).isSuspended).toBe(false);

      const reinstateAuditRow = await prisma.auditLog.findFirst({
        where: {
          action: AuditAction.USER_REINSTATED,
          targetId: studentId,
          actorId: adminId,
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(reinstateAuditRow).not.toBeNull();

      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: studentEmail, password: 'AnotherPass123' })
        .expect(200);
    });
  });
});
