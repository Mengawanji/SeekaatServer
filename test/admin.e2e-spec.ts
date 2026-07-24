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
import {
  CourseStatus,
  EscalationStatus,
  MessageRole,
  PurchaseStatus,
  Role,
} from '@prisma/client';
import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/config/app-config.service';
import { HttpExceptionFilter } from '../src/filters/http-exception.filter';
import { PrismaService } from '../src/database/prisma/prisma.service';
import {
  IMailerService,
  MAILER_SERVICE,
  SendMailInput,
} from '../src/modules/auth/infrastructure/external/mailer/mailer.interface';

class NoopMailerService implements IMailerService {
  sendMail(_input: SendMailInput): Promise<void> {
    return Promise.resolve();
  }
}

interface AdminReportsOverviewBody {
  totalUsers: number;
  activeCourses: number;
  revenueCents: number;
  openEscalations: number;
}

describe('Admin (e2e)', () => {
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

  /** No self-serve admin creation exists yet — admins are seeded directly, as they would be in production (same pattern as users.e2e-spec.ts). */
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

  async function seedStudent(): Promise<{ id: string; accessToken: string }> {
    const student = await prisma.user.create({
      data: {
        email: `e2e-student-${randomUUID()}@example.com`,
        firstName: 'Stu',
        lastName: 'Dent',
        role: Role.STUDENT,
        isEmailVerified: true,
        passwordHash: null,
      },
    });
    const accessToken = jwtService.sign({
      sub: student.id,
      email: student.email,
      role: Role.STUDENT,
    });
    return { id: student.id, accessToken };
  }

  let adminAccessToken: string;

  beforeAll(async () => {
    const admin = await seedAdmin();
    adminAccessToken = admin.accessToken;
  });

  function getOverview() {
    return request(app.getHttpServer())
      .get('/api/v1/admin/reports/overview')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
  }

  describe('RolesGuard enforcement', () => {
    it('rejects unauthenticated access', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/admin/reports/overview')
        .expect(401);
    });

    it('blocks a non-admin caller', async () => {
      const student = await seedStudent();
      await request(app.getHttpServer())
        .get('/api/v1/admin/reports/overview')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(403);
    });
  });

  describe('GET /admin/reports/overview', () => {
    it('reflects platform state across users/courses/purchases/escalations', async () => {
      // The docker-compose.test.yml Postgres instance is shared across every
      // e2e spec file and is never truncated between them (see other e2e
      // specs' identical lack of a reset step), so this asserts on the
      // *delta* this test itself introduces rather than absolute counts.
      const before = (await getOverview()).body as AdminReportsOverviewBody;

      const instructor = await prisma.user.create({
        data: {
          email: `e2e-instructor-${randomUUID()}@example.com`,
          firstName: 'In',
          lastName: 'Structor',
          role: Role.INSTRUCTOR,
          isEmailVerified: true,
          passwordHash: null,
        },
      });
      const student = await prisma.user.create({
        data: {
          email: `e2e-report-student-${randomUUID()}@example.com`,
          firstName: 'Re',
          lastName: 'Porter',
          role: Role.STUDENT,
          isEmailVerified: true,
          passwordHash: null,
        },
      });

      const category = await prisma.category.create({
        data: {
          name: `E2E Admin Reports ${randomUUID()}`,
          slug: `e2e-admin-reports-${randomUUID()}`,
        },
      });

      const publishedCourse = await prisma.course.create({
        data: {
          title: `Published Course ${randomUUID()}`,
          slug: `published-course-${randomUUID()}`,
          description: 'A published course counted as active.',
          priceCents: 5000,
          categoryId: category.id,
          instructorId: instructor.id,
          status: CourseStatus.PUBLISHED,
          publishedAt: new Date(),
        },
      });
      // A DRAFT course must NOT count toward `activeCourses`.
      await prisma.course.create({
        data: {
          title: `Draft Course ${randomUUID()}`,
          slug: `draft-course-${randomUUID()}`,
          description: 'A draft course, not counted as active.',
          priceCents: 3000,
          categoryId: category.id,
          instructorId: instructor.id,
          status: CourseStatus.DRAFT,
        },
      });

      // Only the COMPLETED purchase should count toward revenue.
      await prisma.purchase.create({
        data: {
          studentId: student.id,
          courseId: publishedCourse.id,
          amountCents: 5000,
          status: PurchaseStatus.COMPLETED,
        },
      });
      await prisma.purchase.create({
        data: {
          studentId: student.id,
          courseId: publishedCourse.id,
          amountCents: 3000,
          status: PurchaseStatus.PENDING,
        },
      });

      const conversation = await prisma.conversation.create({
        data: { studentId: student.id, courseId: publishedCourse.id },
      });
      const openMessage = await prisma.message.create({
        data: {
          conversationId: conversation.id,
          role: MessageRole.USER,
          content: 'Why does this not work?',
        },
      });
      // Only the OPEN escalation should count toward `openEscalations`.
      await prisma.escalation.create({
        data: {
          messageId: openMessage.id,
          courseId: publishedCourse.id,
          instructorId: instructor.id,
          status: EscalationStatus.OPEN,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });
      const answeredMessage = await prisma.message.create({
        data: {
          conversationId: conversation.id,
          role: MessageRole.USER,
          content: 'Already answered question.',
        },
      });
      await prisma.escalation.create({
        data: {
          messageId: answeredMessage.id,
          courseId: publishedCourse.id,
          instructorId: instructor.id,
          status: EscalationStatus.ANSWERED,
          instructorAnswer: 'Here you go.',
          answeredAt: new Date(),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });

      const after = (await getOverview()).body as AdminReportsOverviewBody;

      // instructor + student, the admin from `seedAdmin` was created before
      // `before` was captured so it's already baked into that baseline.
      expect(after.totalUsers - before.totalUsers).toBe(2);
      expect(after.activeCourses - before.activeCourses).toBe(1);
      expect(after.revenueCents - before.revenueCents).toBe(5000);
      expect(after.openEscalations - before.openEscalations).toBe(1);
    });
  });
});
