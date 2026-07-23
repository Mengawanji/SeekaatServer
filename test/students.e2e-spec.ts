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
import { PurchaseStatus, Role } from '@prisma/client';
import {
  CreateBucketCommand,
  HeadBucketCommand,
  S3Client,
} from '@aws-sdk/client-s3';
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

interface EnrollmentResponseBody {
  id: string;
  courseId: string;
  course: { id: string; title: string };
  completedAt: string | null;
}

interface ListEnrollmentsResponseBody {
  data: EnrollmentResponseBody[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface LessonProgressResponseBody {
  lessonId: string;
  isCompleted: boolean;
  lastPositionSec: number | null;
}

interface EnrollmentProgressResponseBody {
  enrollmentId: string;
  totalLessons: number;
  completedLessons: number;
  progressPercentage: number;
  lessons: LessonProgressResponseBody[];
}

interface BookmarkResponseBody {
  id: string;
  lessonId: string;
  timestampSec: number | null;
}

interface ListBookmarksResponseBody {
  data: BookmarkResponseBody[];
  meta: { nextCursor: string | null };
}

interface NoteResponseBody {
  id: string;
  lessonId: string;
  content: string;
}

interface ListNotesResponseBody {
  data: NoteResponseBody[];
  meta: { nextCursor: string | null };
}

interface CertificateResponseBody {
  id: string;
  verificationCode: string;
  pdfUrl: string;
  course: { id: string; title: string };
}

interface ListCertificatesResponseBody {
  data: CertificateResponseBody[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface CertificateVerificationResponseBody {
  verificationCode: string;
  studentName: string;
  courseTitle: string;
  pdfUrl: string;
}

const S3_ENDPOINT = process.env.AWS_S3_ENDPOINT ?? 'http://localhost:4566';
const S3_BUCKET = process.env.AWS_S3_BUCKET ?? 'seekaat-test';
const S3_REGION = process.env.AWS_REGION ?? 'us-east-1';

describe('Students (e2e)', () => {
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

    const s3 = new S3Client({
      region: S3_REGION,
      endpoint: S3_ENDPOINT,
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'test',
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'test',
      },
    });
    try {
      await s3.send(new HeadBucketCommand({ Bucket: S3_BUCKET }));
    } catch {
      await s3.send(new CreateBucketCommand({ Bucket: S3_BUCKET }));
    }
  }, 30_000);

  afterAll(async () => {
    await app.close();
  });

  async function seedUser(
    role: Role,
  ): Promise<{ id: string; accessToken: string }> {
    const user = await prisma.user.create({
      data: {
        email: `e2e-students-${role.toLowerCase()}-${randomUUID()}@example.com`,
        firstName: 'Test',
        lastName: role,
        role,
        isEmailVerified: true,
        passwordHash: null,
      },
    });
    const accessToken = jwtService.sign({
      sub: user.id,
      email: user.email,
      role,
    });
    return { id: user.id, accessToken };
  }

  /** Course with `lessonCount` lessons in a single section, plus a purchase+enrollment for `studentId`. */
  async function seedEnrolledCourse(
    studentId: string,
    lessonCount: number,
  ): Promise<{ courseId: string; enrollmentId: string; lessonIds: string[] }> {
    const instructor = await seedUser(Role.INSTRUCTOR);
    const category = await prisma.category.create({
      data: {
        name: `E2E Students Category ${randomUUID()}`,
        slug: `e2e-students-category-${randomUUID()}`,
      },
    });
    const course = await prisma.course.create({
      data: {
        title: `E2E Students Course ${randomUUID()}`,
        slug: `e2e-students-course-${randomUUID()}`,
        description: 'x',
        priceCents: 1000,
        categoryId: category.id,
        instructorId: instructor.id,
      },
    });
    const section = await prisma.section.create({
      data: { courseId: course.id, title: 'Section 1', order: 1 },
    });
    const lessonIds: string[] = [];
    for (let i = 0; i < lessonCount; i++) {
      const lesson = await prisma.lesson.create({
        data: { sectionId: section.id, title: `Lesson ${i + 1}`, order: i + 1 },
      });
      lessonIds.push(lesson.id);
    }

    const purchase = await prisma.purchase.create({
      data: {
        studentId,
        courseId: course.id,
        amountCents: 1000,
        status: PurchaseStatus.COMPLETED,
      },
    });
    const enrollment = await prisma.enrollment.create({
      data: { studentId, courseId: course.id, purchaseId: purchase.id },
    });

    return { courseId: course.id, enrollmentId: enrollment.id, lessonIds };
  }

  describe('GET /students/me/enrollments [offset]', () => {
    it("lists the caller's enrollments with a nested course summary", async () => {
      const student = await seedUser(Role.STUDENT);
      const { courseId } = await seedEnrolledCourse(student.id, 1);

      const res = await request(app.getHttpServer())
        .get('/api/v1/students/me/enrollments')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);

      const body = res.body as ListEnrollmentsResponseBody;
      expect(body.data).toHaveLength(1);
      expect(body.data[0].course.id).toBe(courseId);
      expect(body.meta.total).toBe(1);
    });

    it('does not leak another student\'s enrollments', async () => {
      const studentA = await seedUser(Role.STUDENT);
      const studentB = await seedUser(Role.STUDENT);
      await seedEnrolledCourse(studentA.id, 1);

      const res = await request(app.getHttpServer())
        .get('/api/v1/students/me/enrollments')
        .set('Authorization', `Bearer ${studentB.accessToken}`)
        .expect(200);

      expect((res.body as ListEnrollmentsResponseBody).data).toHaveLength(0);
    });
  });

  describe('GET /enrollments/:id/progress (ownership-checked)', () => {
    it('blocks a non-owning student', async () => {
      const student = await seedUser(Role.STUDENT);
      const other = await seedUser(Role.STUDENT);
      const { enrollmentId } = await seedEnrolledCourse(student.id, 1);

      await request(app.getHttpServer())
        .get(`/api/v1/enrollments/${enrollmentId}/progress`)
        .set('Authorization', `Bearer ${other.accessToken}`)
        .expect(403);
    });

    it('returns 404 for a non-existent enrollment', async () => {
      const student = await seedUser(Role.STUDENT);
      await request(app.getHttpServer())
        .get(`/api/v1/enrollments/${randomUUID()}/progress`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(404);
    });

    it('reports 0% progress with no Progress rows yet', async () => {
      const student = await seedUser(Role.STUDENT);
      const { enrollmentId } = await seedEnrolledCourse(student.id, 2);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/enrollments/${enrollmentId}/progress`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);

      const body = res.body as EnrollmentProgressResponseBody;
      expect(body.totalLessons).toBe(2);
      expect(body.completedLessons).toBe(0);
      expect(body.progressPercentage).toBe(0);
    });
  });

  describe('PATCH /enrollments/:id/lessons/:lessonId/progress', () => {
    it('blocks a non-owning student', async () => {
      const student = await seedUser(Role.STUDENT);
      const other = await seedUser(Role.STUDENT);
      const { enrollmentId, lessonIds } = await seedEnrolledCourse(
        student.id,
        1,
      );

      await request(app.getHttpServer())
        .patch(
          `/api/v1/enrollments/${enrollmentId}/lessons/${lessonIds[0]}/progress`,
        )
        .set('Authorization', `Bearer ${other.accessToken}`)
        .send({ isCompleted: true })
        .expect(403);
    });

    it("rejects a lessonId that isn't part of the enrollment's course", async () => {
      const student = await seedUser(Role.STUDENT);
      const { enrollmentId } = await seedEnrolledCourse(student.id, 1);

      await request(app.getHttpServer())
        .patch(
          `/api/v1/enrollments/${enrollmentId}/lessons/${randomUUID()}/progress`,
        )
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ isCompleted: true })
        .expect(404);
    });

    it('persists a resume position without marking the lesson complete', async () => {
      const student = await seedUser(Role.STUDENT);
      const { enrollmentId, lessonIds } = await seedEnrolledCourse(
        student.id,
        1,
      );

      const res = await request(app.getHttpServer())
        .patch(
          `/api/v1/enrollments/${enrollmentId}/lessons/${lessonIds[0]}/progress`,
        )
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ lastPositionSec: 90 })
        .expect(200);

      const body = res.body as LessonProgressResponseBody;
      expect(body.lastPositionSec).toBe(90);
      expect(body.isCompleted).toBe(false);
    });

    describe('exit criterion: completing the last lesson issues exactly one Certificate', () => {
      it('issues a Certificate on the final lesson, and re-marking it complete does not issue a second one', async () => {
        const student = await seedUser(Role.STUDENT);
        const { enrollmentId, lessonIds } = await seedEnrolledCourse(
          student.id,
          2,
        );

        // Complete the first lesson — not yet 100%, no certificate.
        await request(app.getHttpServer())
          .patch(
            `/api/v1/enrollments/${enrollmentId}/lessons/${lessonIds[0]}/progress`,
          )
          .set('Authorization', `Bearer ${student.accessToken}`)
          .send({ isCompleted: true })
          .expect(200);

        let certCount = await prisma.certificate.count({
          where: { enrollmentId },
        });
        expect(certCount).toBe(0);

        // Complete the last lesson — should deterministically issue exactly one Certificate.
        await request(app.getHttpServer())
          .patch(
            `/api/v1/enrollments/${enrollmentId}/lessons/${lessonIds[1]}/progress`,
          )
          .set('Authorization', `Bearer ${student.accessToken}`)
          .send({ isCompleted: true })
          .expect(200);

        const enrollment = await prisma.enrollment.findUniqueOrThrow({
          where: { id: enrollmentId },
        });
        expect(enrollment.completedAt).not.toBeNull();

        certCount = await prisma.certificate.count({ where: { enrollmentId } });
        expect(certCount).toBe(1);

        const certificate = await prisma.certificate.findUniqueOrThrow({
          where: { enrollmentId },
        });
        expect(certificate.verificationCode).toBeTruthy();
        expect(certificate.pdfUrl).toContain('https://');

        // Re-submitting completion for the same last lesson must not create a second certificate.
        await request(app.getHttpServer())
          .patch(
            `/api/v1/enrollments/${enrollmentId}/lessons/${lessonIds[1]}/progress`,
          )
          .set('Authorization', `Bearer ${student.accessToken}`)
          .send({ isCompleted: true })
          .expect(200);

        certCount = await prisma.certificate.count({ where: { enrollmentId } });
        expect(certCount).toBe(1);

        // GET /students/me/certificates reflects it.
        const listRes = await request(app.getHttpServer())
          .get('/api/v1/students/me/certificates')
          .set('Authorization', `Bearer ${student.accessToken}`)
          .expect(200);
        const listBody = listRes.body as ListCertificatesResponseBody;
        expect(listBody.data).toHaveLength(1);
        expect(listBody.data[0].verificationCode).toBe(
          certificate.verificationCode,
        );

        // Exit criterion: public verification endpoint works with no auth.
        const verifyRes = await request(app.getHttpServer())
          .get(`/api/v1/certificates/verify/${certificate.verificationCode}`)
          .expect(200);
        const verifyBody =
          verifyRes.body as CertificateVerificationResponseBody;
        expect(verifyBody.verificationCode).toBe(certificate.verificationCode);
        expect(verifyBody.pdfUrl).toBe(certificate.pdfUrl);
      }, 30_000);
    });

    it('returns 404 verifying an unknown certificate code, with no auth required', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/certificates/verify/does-not-exist')
        .expect(404);
    });
  });

  describe('bookmarks', () => {
    it('blocks a non-owning student from creating or listing bookmarks', async () => {
      const student = await seedUser(Role.STUDENT);
      const other = await seedUser(Role.STUDENT);
      const { enrollmentId, lessonIds } = await seedEnrolledCourse(
        student.id,
        1,
      );

      await request(app.getHttpServer())
        .post(`/api/v1/enrollments/${enrollmentId}/bookmarks`)
        .set('Authorization', `Bearer ${other.accessToken}`)
        .send({ lessonId: lessonIds[0] })
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/enrollments/${enrollmentId}/bookmarks`)
        .set('Authorization', `Bearer ${other.accessToken}`)
        .expect(403);
    });

    it('creates and lists a bookmark (cursor-paginated)', async () => {
      const student = await seedUser(Role.STUDENT);
      const { enrollmentId, lessonIds } = await seedEnrolledCourse(
        student.id,
        1,
      );

      const createRes = await request(app.getHttpServer())
        .post(`/api/v1/enrollments/${enrollmentId}/bookmarks`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ lessonId: lessonIds[0], timestampSec: 42, note: 'Key point' })
        .expect(201);
      expect((createRes.body as BookmarkResponseBody).timestampSec).toBe(42);

      const listRes = await request(app.getHttpServer())
        .get(`/api/v1/enrollments/${enrollmentId}/bookmarks`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);
      const listBody = listRes.body as ListBookmarksResponseBody;
      expect(listBody.data).toHaveLength(1);
      expect(listBody.meta.nextCursor).toBeNull();
    });

    it("rejects a lessonId outside the enrollment's course", async () => {
      const student = await seedUser(Role.STUDENT);
      const { enrollmentId } = await seedEnrolledCourse(student.id, 1);

      await request(app.getHttpServer())
        .post(`/api/v1/enrollments/${enrollmentId}/bookmarks`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ lessonId: randomUUID() })
        .expect(404);
    });
  });

  describe('notes', () => {
    it('creates and lists a note (cursor-paginated)', async () => {
      const student = await seedUser(Role.STUDENT);
      const { enrollmentId, lessonIds } = await seedEnrolledCourse(
        student.id,
        1,
      );

      const createRes = await request(app.getHttpServer())
        .post(`/api/v1/enrollments/${enrollmentId}/notes`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ lessonId: lessonIds[0], content: 'Remember this' })
        .expect(201);
      expect((createRes.body as NoteResponseBody).content).toBe(
        'Remember this',
      );

      const listRes = await request(app.getHttpServer())
        .get(`/api/v1/enrollments/${enrollmentId}/notes`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);
      const listBody = listRes.body as ListNotesResponseBody;
      expect(listBody.data).toHaveLength(1);
    });

    it('blocks a non-owning student', async () => {
      const student = await seedUser(Role.STUDENT);
      const other = await seedUser(Role.STUDENT);
      const { enrollmentId, lessonIds } = await seedEnrolledCourse(
        student.id,
        1,
      );

      await request(app.getHttpServer())
        .post(`/api/v1/enrollments/${enrollmentId}/notes`)
        .set('Authorization', `Bearer ${other.accessToken}`)
        .send({ lessonId: lessonIds[0], content: 'Should fail' })
        .expect(403);
    });
  });
});
