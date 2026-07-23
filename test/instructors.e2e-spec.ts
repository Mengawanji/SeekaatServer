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
  AuditAction,
  EscalationStatus,
  InstructorApprovalStatus,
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

/** Avoids real SMTP connection attempts (slow/failing in the test env) — this suite doesn't need to read email contents. */
class NoopMailerService implements IMailerService {
  sendMail(_input: SendMailInput): Promise<void> {
    return Promise.resolve();
  }
}

interface InstructorApplicationResponseBody {
  id: string;
  userId: string;
  status: InstructorApprovalStatus;
  rejectionReason: string | null;
  applicantEmail?: string;
}

interface ListApplicationsResponseBody {
  data: InstructorApplicationResponseBody[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface InstructorAnalyticsResponseBody {
  totalCourses: number;
  totalEnrollments: number;
  completedEnrollments: number;
  completionRate: number;
  revenueCents: number;
  totalEscalations: number;
  openEscalations: number;
}

interface AuthResponseBody {
  accessToken: string;
  user: { id: string; role: Role };
}

describe('Instructors (e2e)', () => {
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

  const applicantEmail = `e2e-applicant-${randomUUID()}@example.com`;
  const applicantPassword = 'Sup3rSecret!';
  let applicantId: string;
  let applicantAccessToken: string;
  let applicationId: string;

  async function seedAdmin(): Promise<{ id: string; accessToken: string }> {
    const admin = await prisma.user.create({
      data: {
        email: `e2e-instr-admin-${randomUUID()}@example.com`,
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
        email: applicantEmail,
        password: applicantPassword,
        firstName: 'Grace',
        lastName: 'Hopper',
      })
      .expect(201);
    applicantId = (registerRes.body as AuthResponseBody).user.id;

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: applicantEmail, password: applicantPassword })
      .expect(200);
    applicantAccessToken = (loginRes.body as AuthResponseBody).accessToken;
  });

  describe('RolesGuard enforcement pre-approval (exit criterion)', () => {
    it('blocks an unauthenticated caller from applying', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/instructors/apply')
        .send({})
        .expect(401);
    });

    it('blocks a STUDENT from listing applications or reviewing them', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/instructors/applications')
        .set('Authorization', `Bearer ${applicantAccessToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .patch(`/api/v1/instructors/applications/${randomUUID()}/approve`)
        .set('Authorization', `Bearer ${applicantAccessToken}`)
        .expect(403);
    });

    it('blocks a STUDENT (even with a PENDING application) from the INSTRUCTOR-gated analytics endpoint', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/instructors/me/analytics')
        .set('Authorization', `Bearer ${applicantAccessToken}`)
        .expect(403);
    });
  });

  describe('POST /instructors/apply', () => {
    it('creates a PENDING application for the caller', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/instructors/apply')
        .set('Authorization', `Bearer ${applicantAccessToken}`)
        .send({ bio: 'Experienced educator', headline: 'Senior Engineer' })
        .expect(201);

      const body = res.body as InstructorApplicationResponseBody;
      expect(body.status).toBe(InstructorApprovalStatus.PENDING);
      expect(body.userId).toBe(applicantId);
      applicationId = body.id;
    });

    it('rejects a second application while one is already pending', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/instructors/apply')
        .set('Authorization', `Bearer ${applicantAccessToken}`)
        .send({ bio: 'Trying again' })
        .expect(409);
    });
  });

  describe('GET /instructors/applications (admin review queue)', () => {
    it('lets an ADMIN list applications filtered by status', async () => {
      const { accessToken: adminToken } = await seedAdmin();

      const res = await request(app.getHttpServer())
        .get('/api/v1/instructors/applications')
        .query({ status: InstructorApprovalStatus.PENDING })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as ListApplicationsResponseBody;
      expect(body.data.some((a) => a.id === applicationId)).toBe(true);
      const found = body.data.find((a) => a.id === applicationId);
      expect(found?.applicantEmail).toBe(applicantEmail);
    });
  });

  describe('reject then re-apply then approve', () => {
    it('returns 404 approving a non-existent application', async () => {
      const { accessToken: adminToken } = await seedAdmin();
      await request(app.getHttpServer())
        .patch(`/api/v1/instructors/applications/${randomUUID()}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
    });

    it('rejects the application, writing an AuditLog row and leaving the applicant a STUDENT', async () => {
      const { id: adminId, accessToken: adminToken } = await seedAdmin();

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/instructors/applications/${applicationId}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Insufficient credentials' })
        .expect(200);

      const body = res.body as InstructorApplicationResponseBody;
      expect(body.status).toBe(InstructorApprovalStatus.REJECTED);
      expect(body.rejectionReason).toBe('Insufficient credentials');

      const auditRow = await prisma.auditLog.findFirst({
        where: {
          action: AuditAction.INSTRUCTOR_REJECTED,
          targetId: applicantId,
          actorId: adminId,
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(auditRow).not.toBeNull();

      const applicantUser = await prisma.user.findUniqueOrThrow({
        where: { id: applicantId },
      });
      expect(applicantUser.role).toBe(Role.STUDENT);
    });

    it('rejects approving/rejecting an application that is no longer pending', async () => {
      const { accessToken: adminToken } = await seedAdmin();
      await request(app.getHttpServer())
        .patch(`/api/v1/instructors/applications/${applicationId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
    });

    it('allows the applicant to resubmit after rejection, resetting to PENDING', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/instructors/apply')
        .set('Authorization', `Bearer ${applicantAccessToken}`)
        .send({ bio: 'Updated credentials', headline: 'Staff Engineer' })
        .expect(201);

      const body = res.body as InstructorApplicationResponseBody;
      expect(body.status).toBe(InstructorApprovalStatus.PENDING);
      expect(body.id).toBe(applicationId);
      expect(body.rejectionReason).toBeNull();
    });

    it('approves the resubmitted application, sets role=INSTRUCTOR, and writes an AuditLog row', async () => {
      const { id: adminId, accessToken: adminToken } = await seedAdmin();

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/instructors/applications/${applicationId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as InstructorApplicationResponseBody;
      expect(body.status).toBe(InstructorApprovalStatus.APPROVED);

      const auditRow = await prisma.auditLog.findFirst({
        where: {
          action: AuditAction.INSTRUCTOR_APPROVED,
          targetId: applicantId,
          actorId: adminId,
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(auditRow).not.toBeNull();

      const applicantUser = await prisma.user.findUniqueOrThrow({
        where: { id: applicantId },
      });
      expect(applicantUser.role).toBe(Role.INSTRUCTOR);
    });

    it('rejects re-approving an already-approved application', async () => {
      const { accessToken: adminToken } = await seedAdmin();
      await request(app.getHttpServer())
        .patch(`/api/v1/instructors/applications/${applicationId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
    });

    it('rejects a second apply while already an approved instructor', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/instructors/apply')
        .set('Authorization', `Bearer ${applicantAccessToken}`)
        .send({})
        .expect(409);
    });
  });

  describe('GET /instructors/me/analytics (exit criterion: correct aggregates against seeded data)', () => {
    let instructorAccessToken: string;

    beforeAll(async () => {
      // Fresh token: the JWT issued before approval still carries role=STUDENT.
      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: applicantEmail, password: applicantPassword })
        .expect(200);
      instructorAccessToken = (loginRes.body as AuthResponseBody).accessToken;

      // Seed catalog/commerce/escalation rows directly via Prisma: `courses`,
      // `students`, and `chat` (Phases 4/7/9) aren't built yet, but their
      // tables already exist per the Phase 0 migration.
      const category = await prisma.category.create({
        data: {
          name: `E2E Analytics Category ${randomUUID()}`,
          slug: `e2e-analytics-category-${randomUUID()}`,
        },
      });
      const course = await prisma.course.create({
        data: {
          title: 'Analytics Test Course',
          slug: `analytics-test-course-${randomUUID()}`,
          description: 'Course used to validate instructor analytics',
          priceCents: 2000,
          categoryId: category.id,
          instructorId: applicantId,
        },
      });

      const studentOne = await prisma.user.create({
        data: {
          email: `e2e-analytics-student-1-${randomUUID()}@example.com`,
          firstName: 'Student',
          lastName: 'One',
          role: Role.STUDENT,
          isEmailVerified: true,
          passwordHash: null,
        },
      });
      const studentTwo = await prisma.user.create({
        data: {
          email: `e2e-analytics-student-2-${randomUUID()}@example.com`,
          firstName: 'Student',
          lastName: 'Two',
          role: Role.STUDENT,
          isEmailVerified: true,
          passwordHash: null,
        },
      });

      const purchaseOne = await prisma.purchase.create({
        data: {
          studentId: studentOne.id,
          courseId: course.id,
          amountCents: 5000,
          status: PurchaseStatus.COMPLETED,
        },
      });
      const purchaseTwo = await prisma.purchase.create({
        data: {
          studentId: studentTwo.id,
          courseId: course.id,
          amountCents: 7000,
          status: PurchaseStatus.COMPLETED,
        },
      });

      await prisma.enrollment.create({
        data: {
          studentId: studentOne.id,
          courseId: course.id,
          purchaseId: purchaseOne.id,
          completedAt: null,
        },
      });
      await prisma.enrollment.create({
        data: {
          studentId: studentTwo.id,
          courseId: course.id,
          purchaseId: purchaseTwo.id,
          completedAt: new Date(),
        },
      });

      const conversation = await prisma.conversation.create({
        data: { studentId: studentOne.id, courseId: course.id },
      });
      const openMessage = await prisma.message.create({
        data: {
          conversationId: conversation.id,
          role: 'USER',
          content: 'What is the difference between X and Y?',
        },
      });
      const answeredMessage = await prisma.message.create({
        data: {
          conversationId: conversation.id,
          role: 'USER',
          content: 'How does this concept apply in practice?',
        },
      });
      const sevenDays = 7 * 24 * 60 * 60 * 1000;
      await prisma.escalation.create({
        data: {
          messageId: openMessage.id,
          courseId: course.id,
          instructorId: applicantId,
          status: EscalationStatus.OPEN,
          expiresAt: new Date(Date.now() + sevenDays),
        },
      });
      await prisma.escalation.create({
        data: {
          messageId: answeredMessage.id,
          courseId: course.id,
          instructorId: applicantId,
          status: EscalationStatus.ANSWERED,
          answeredAt: new Date(),
          expiresAt: new Date(Date.now() + sevenDays),
        },
      });
    });

    it('returns correct aggregates for the current instructor', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/instructors/me/analytics')
        .set('Authorization', `Bearer ${instructorAccessToken}`)
        .expect(200);

      const body = res.body as InstructorAnalyticsResponseBody;
      expect(body.totalCourses).toBe(1);
      expect(body.totalEnrollments).toBe(2);
      expect(body.completedEnrollments).toBe(1);
      expect(body.completionRate).toBe(50);
      expect(body.revenueCents).toBe(12000);
      expect(body.totalEscalations).toBe(2);
      expect(body.openEscalations).toBe(1);
    });
  });
});
