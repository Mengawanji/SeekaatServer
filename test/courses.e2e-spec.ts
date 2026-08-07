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
  CourseLevel,
  CourseStatus,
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

interface CategoryResponseBody {
  id: string;
  name: string;
  slug: string;
}

interface CourseResponseBody {
  id: string;
  slug: string;
  title: string;
  status: CourseStatus;
  instructorId: string;
  rejectionReason: string | null;
}

interface ListCoursesResponseBody {
  data: CourseResponseBody[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface ReviewResponseBody {
  id: string;
  courseId: string;
  studentId: string;
  rating: number;
}

interface ListReviewsResponseBody {
  data: ReviewResponseBody[];
  meta: { nextCursor: string | null };
}

interface MessageResponseBody {
  message: string;
}

describe('Courses (e2e)', () => {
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

  async function seedUser(
    role: Role,
  ): Promise<{ id: string; accessToken: string }> {
    const user = await prisma.user.create({
      data: {
        email: `e2e-courses-${role.toLowerCase()}-${randomUUID()}@example.com`,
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

  async function seedCategory(): Promise<{ id: string }> {
    const category = await prisma.category.create({
      data: {
        name: `E2E Category ${randomUUID()}`,
        slug: `e2e-category-${randomUUID()}`,
      },
    });
    return { id: category.id };
  }

  /** Seeds a Section + Lesson directly via Prisma — `lessons` (Phase 5) isn't built yet. */
  async function seedLesson(courseId: string): Promise<void> {
    const section = await prisma.section.create({
      data: { courseId, title: 'Section 1', order: 1 },
    });
    await prisma.lesson.create({
      data: { sectionId: section.id, title: 'Lesson 1', order: 1 },
    });
  }

  /** Seeds an Enrollment (+ backing Purchase) directly via Prisma — `students`/`payments` (Phases 7/8) aren't built yet. */
  async function seedEnrollment(
    studentId: string,
    courseId: string,
  ): Promise<void> {
    const purchase = await prisma.purchase.create({
      data: {
        studentId,
        courseId,
        amountCents: 1999,
        status: PurchaseStatus.COMPLETED,
      },
    });
    await prisma.enrollment.create({
      data: { studentId, courseId, purchaseId: purchase.id },
    });
  }

  describe('categories', () => {
    it('lists categories publicly', async () => {
      await request(app.getHttpServer()).get('/api/v1/categories').expect(200);
    });

    it('blocks a non-admin from creating a category', async () => {
      const { accessToken } = await seedUser(Role.STUDENT);
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ name: 'Should Fail' })
        .expect(403);
    });

    it('lets an admin create a category with a derived slug', async () => {
      const { accessToken } = await seedUser(Role.ADMIN);
      const name = `Data Science ${randomUUID()}`;

      const res = await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ name })
        .expect(201);

      const body = res.body as CategoryResponseBody;
      expect(body.name).toBe(name);
      expect(body.slug).toBeTruthy();
    });

    it('rejects a duplicate category name with 409', async () => {
      const { accessToken } = await seedUser(Role.ADMIN);
      const name = `Duplicate Category ${randomUUID()}`;

      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ name })
        .expect(201);

      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ name })
        .expect(409);
    });
  });

  describe('course lifecycle: create -> edit -> submit -> approve -> archive', () => {
    let instructor: { id: string; accessToken: string };
    let otherInstructor: { id: string; accessToken: string };
    let admin: { id: string; accessToken: string };
    let category: { id: string };
    let courseId: string;
    let courseSlug: string;

    beforeAll(async () => {
      instructor = await seedUser(Role.INSTRUCTOR);
      otherInstructor = await seedUser(Role.INSTRUCTOR);
      admin = await seedUser(Role.ADMIN);
      category = await seedCategory();
    });

    it('blocks a STUDENT from creating a course', async () => {
      const student = await seedUser(Role.STUDENT);
      await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({
          title: 'Should fail',
          description: 'x',
          priceCents: 0,
          categoryId: category.id,
        })
        .expect(403);
    });

    it('creates a DRAFT course with a derived slug', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          title: `Intro to E2E Testing ${randomUUID()}`,
          description: 'Learn to test end to end',
          priceCents: 4999,
          level: CourseLevel.BEGINNER,
          categoryId: category.id,
        })
        .expect(201);

      const body = res.body as CourseResponseBody;
      expect(body.status).toBe(CourseStatus.DRAFT);
      expect(body.slug).toBeTruthy();
      expect(body.instructorId).toBe(instructor.id);
      courseId = body.id;
      courseSlug = body.slug;
    });

    it('rejects a client-sent status on create/update — state transitions are server-side only (exit criterion)', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          title: `Client Cannot Set Status ${randomUUID()}`,
          description: 'x',
          priceCents: 0,
          categoryId: category.id,
          status: CourseStatus.PUBLISHED,
        })
        .expect(400); // whitelist:true + forbidNonWhitelisted:true reject the unknown field

      await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ status: CourseStatus.PUBLISHED })
        .expect(400);
    });

    it('rejects creation with a non-existent categoryId', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          title: 'Bad category',
          description: 'x',
          priceCents: 0,
          categoryId: randomUUID(),
        })
        .expect(404);
    });

    it('hides the DRAFT course from anonymous callers and the wrong instructor, but reveals it to the owner and admin', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseSlug}`)
        .expect(404);

      await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseSlug}`)
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .expect(404);

      await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseSlug}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseSlug}`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
    });

    it('blocks a non-owning instructor from editing the course', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}`)
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .send({ title: 'Hijacked title' })
        .expect(403);
    });

    it('lets the owning instructor edit the DRAFT course', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Intro to E2E Testing (Updated)' })
        .expect(200);

      expect((res.body as CourseResponseBody).title).toBe(
        'Intro to E2E Testing (Updated)',
      );
    });

    it('rejects submit-for-review with no sections/lessons (422)', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/submit-for-review`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(422);
    });

    it('submits for review once a section with a lesson exists', async () => {
      await seedLesson(courseId);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/submit-for-review`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);

      expect((res.body as CourseResponseBody).status).toBe(
        CourseStatus.IN_REVIEW,
      );
    });

    it('blocks edits while IN_REVIEW', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Should be blocked' })
        .expect(409);
    });

    it('rejects a second submit-for-review while already IN_REVIEW', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/submit-for-review`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(409);
    });

    it('blocks a non-admin from approving', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}/approve`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(403);
    });

    it('approves the course, writing an AuditLog row, and it becomes publicly visible', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}/approve`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);

      expect((res.body as CourseResponseBody).status).toBe(
        CourseStatus.PUBLISHED,
      );

      const auditRow = await prisma.auditLog.findFirst({
        where: {
          action: AuditAction.COURSE_APPROVED,
          targetId: courseId,
          actorId: admin.id,
        },
      });
      expect(auditRow).not.toBeNull();

      await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseSlug}`)
        .expect(200);
    });

    it('rejects re-approving an already-published course', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}/approve`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(409);
    });

    it('now allows edits again since the course left IN_REVIEW', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ subtitle: 'Live edits are allowed post-publish' })
        .expect(200);
    });

    it('blocks a non-owning instructor from archiving', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}/archive`)
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .expect(403);
    });

    it('lets the owning instructor archive the published course, writing an AuditLog row', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}/archive`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);

      expect((res.body as CourseResponseBody).status).toBe(
        CourseStatus.ARCHIVED,
      );

      const auditRow = await prisma.auditLog.findFirst({
        where: {
          action: AuditAction.COURSE_ARCHIVED,
          targetId: courseId,
          actorId: instructor.id,
        },
      });
      expect(auditRow).not.toBeNull();
    });

    it('rejects archiving a course that is not published', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}/archive`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(409);
    });
  });

  describe('reject flow', () => {
    it('rejects a submitted course back to DRAFT with a reason, writing an AuditLog row', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const admin = await seedUser(Role.ADMIN);
      const category = await seedCategory();

      const createRes = await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          title: `Course To Reject ${randomUUID()}`,
          description: 'x',
          priceCents: 0,
          categoryId: category.id,
        })
        .expect(201);
      const courseId = (createRes.body as CourseResponseBody).id;

      await seedLesson(courseId);
      await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/submit-for-review`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);

      const rejectRes = await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}/reject`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ reason: 'Needs more content' })
        .expect(200);

      const body = rejectRes.body as CourseResponseBody;
      expect(body.status).toBe(CourseStatus.DRAFT);
      expect(body.rejectionReason).toBe('Needs more content');

      const auditRow = await prisma.auditLog.findFirst({
        where: {
          action: AuditAction.COURSE_REJECTED,
          targetId: courseId,
          actorId: admin.id,
        },
      });
      expect(auditRow).not.toBeNull();

      // Rejected courses return to DRAFT, so they're editable again.
      await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Revised after rejection' })
        .expect(200);
    });
  });

  describe('catalog listing and full-text search', () => {
    let category: { id: string };
    let cheapCourseSlug: string;
    let expensiveCourseTitle: string;

    beforeAll(async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const admin = await seedUser(Role.ADMIN);
      category = await seedCategory();

      async function publishCourse(
        title: string,
        priceCents: number,
        level: CourseLevel,
      ): Promise<string> {
        const createRes = await request(app.getHttpServer())
          .post('/api/v1/courses')
          .set('Authorization', `Bearer ${instructor.accessToken}`)
          .send({
            title,
            description: 'x',
            priceCents,
            level,
            categoryId: category.id,
          })
          .expect(201);
        const body = createRes.body as CourseResponseBody;
        await seedLesson(body.id);
        await request(app.getHttpServer())
          .post(`/api/v1/courses/${body.id}/submit-for-review`)
          .set('Authorization', `Bearer ${instructor.accessToken}`)
          .expect(200);
        await request(app.getHttpServer())
          .patch(`/api/v1/courses/${body.id}/approve`)
          .set('Authorization', `Bearer ${admin.accessToken}`)
          .expect(200);
        return body.slug;
      }

      expensiveCourseTitle = `Zephyr Distributed Systems Masterclass ${randomUUID()}`;
      cheapCourseSlug = await publishCourse(
        `Cheap Beginner Course ${randomUUID()}`,
        500,
        CourseLevel.BEGINNER,
      );
      await publishCourse(expensiveCourseTitle, 9999, CourseLevel.ADVANCED);

      // Weakly-relevant: "distributed" only appears in the description
      // (search-vector weight 'C'), never in the title (weight 'A') —
      // used to assert rank ordering, not just match presence.
      const weakMatchTitle = `Beginner Fundamentals ${randomUUID()}`;
      const weakMatchRes = await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          title: weakMatchTitle,
          description: 'Touches briefly on distributed concepts as an aside',
          priceCents: 100,
          categoryId: category.id,
        })
        .expect(201);
      const weakMatchBody = weakMatchRes.body as CourseResponseBody;
      await seedLesson(weakMatchBody.id);
      await request(app.getHttpServer())
        .post(`/api/v1/courses/${weakMatchBody.id}/submit-for-review`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/api/v1/courses/${weakMatchBody.id}/approve`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
    });

    it('only lists PUBLISHED courses, filtered by category/level/price', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/courses')
        .query({
          categoryId: category.id,
          level: CourseLevel.BEGINNER,
          maxPrice: 1000,
        })
        .expect(200);

      const body = res.body as ListCoursesResponseBody;
      expect(body.data.every((c) => c.status === CourseStatus.PUBLISHED)).toBe(
        true,
      );
      expect(body.data.some((c) => c.slug === cheapCourseSlug)).toBe(true);
    });

    it('finds a course via Postgres full-text search on title', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/courses')
        .query({ q: 'Zephyr Distributed Systems' })
        .expect(200);

      const body = res.body as ListCoursesResponseBody;
      expect(body.data.some((c) => c.title === expensiveCourseTitle)).toBe(
        true,
      );
    });

    it('ranks a title match above a description-only match (exit criterion: relevance-ranked results)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/courses')
        .query({ q: 'distributed' })
        .expect(200);

      const body = res.body as ListCoursesResponseBody;
      const titles = body.data.map((c) => c.title);
      const titleMatchIndex = titles.indexOf(expensiveCourseTitle);
      const descriptionMatchIndex = titles.findIndex((t) =>
        t.startsWith('Beginner Fundamentals'),
      );
      expect(titleMatchIndex).toBeGreaterThanOrEqual(0);
      expect(descriptionMatchIndex).toBeGreaterThanOrEqual(0);
      expect(titleMatchIndex).toBeLessThan(descriptionMatchIndex);
    });
  });

  describe('instructor/admin scoped listing (§12 Risk #2)', () => {
    let instructorA: { id: string; accessToken: string };
    let instructorB: { id: string; accessToken: string };
    let admin: { id: string; accessToken: string };
    let student: { id: string; accessToken: string };
    let category: { id: string };
    let courseADraftId: string;
    let courseAInReviewId: string;
    let courseBDraftId: string;

    async function createCourse(
      instructor: { accessToken: string },
      title: string,
    ): Promise<string> {
      const res = await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          title,
          description: 'x',
          priceCents: 1000,
          categoryId: category.id,
        })
        .expect(201);
      return (res.body as CourseResponseBody).id;
    }

    beforeAll(async () => {
      instructorA = await seedUser(Role.INSTRUCTOR);
      instructorB = await seedUser(Role.INSTRUCTOR);
      admin = await seedUser(Role.ADMIN);
      student = await seedUser(Role.STUDENT);
      category = await seedCategory();

      courseADraftId = await createCourse(
        instructorA,
        `Scoped Listing Draft A ${randomUUID()}`,
      );

      const inReviewTitle = `Scoped Listing In-Review A ${randomUUID()}`;
      courseAInReviewId = await createCourse(instructorA, inReviewTitle);
      await seedLesson(courseAInReviewId);
      await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseAInReviewId}/submit-for-review`)
        .set('Authorization', `Bearer ${instructorA.accessToken}`)
        .expect(200);

      courseBDraftId = await createCourse(
        instructorB,
        `Scoped Listing Draft B ${randomUUID()}`,
      );
    });

    it('never lets a student see IN_REVIEW/DRAFT courses via any param combination', async () => {
      const attempts = [
        { status: CourseStatus.IN_REVIEW },
        { status: CourseStatus.DRAFT },
        { instructorId: instructorA.id },
        { instructorId: instructorA.id, status: CourseStatus.DRAFT },
        { mine: true },
        { mine: true, status: CourseStatus.IN_REVIEW },
      ];

      for (const query of attempts) {
        const res = await request(app.getHttpServer())
          .get('/api/v1/courses')
          .set('Authorization', `Bearer ${student.accessToken}`)
          .query(query)
          .expect(200);
        const body = res.body as ListCoursesResponseBody;
        expect(
          body.data.some((c) =>
            [courseADraftId, courseAInReviewId, courseBDraftId].includes(c.id),
          ),
        ).toBe(false);
      }

      // Same assertion unauthenticated.
      for (const query of attempts) {
        const res = await request(app.getHttpServer())
          .get('/api/v1/courses')
          .query(query)
          .expect(200);
        const body = res.body as ListCoursesResponseBody;
        expect(
          body.data.some((c) =>
            [courseADraftId, courseAInReviewId, courseBDraftId].includes(c.id),
          ),
        ).toBe(false);
      }
    });

    it('lets an instructor with mine=true see only their own non-published courses', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/courses')
        .set('Authorization', `Bearer ${instructorA.accessToken}`)
        .query({ mine: true })
        .expect(200);

      const body = res.body as ListCoursesResponseBody;
      const ids = body.data.map((c) => c.id);
      expect(ids).toEqual(
        expect.arrayContaining([courseADraftId, courseAInReviewId]),
      );
      expect(ids).not.toContain(courseBDraftId);
    });

    it("does not let an instructor see another instructor's non-published courses via instructorId", async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/courses')
        .set('Authorization', `Bearer ${instructorA.accessToken}`)
        .query({ instructorId: instructorB.id, status: CourseStatus.DRAFT })
        .expect(200);

      const body = res.body as ListCoursesResponseBody;
      expect(body.data.some((c) => c.id === courseBDraftId)).toBe(false);
    });

    it('lets an admin filter status=IN_REVIEW across all instructors', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/courses')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .query({ status: CourseStatus.IN_REVIEW })
        .expect(200);

      const body = res.body as ListCoursesResponseBody;
      const ids = body.data.map((c) => c.id);
      expect(ids).toContain(courseAInReviewId);
      expect(ids).not.toContain(courseADraftId);
      expect(ids).not.toContain(courseBDraftId);
    });

    it('lets an admin combine instructorId+status for a specific instructor', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/courses')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .query({ instructorId: instructorA.id, status: CourseStatus.DRAFT })
        .expect(200);

      const body = res.body as ListCoursesResponseBody;
      const ids = body.data.map((c) => c.id);
      expect(ids).toEqual([courseADraftId]);
    });
  });

  describe('reviews', () => {
    let instructor: { id: string; accessToken: string };
    let admin: { id: string; accessToken: string };
    let courseId: string;

    beforeAll(async () => {
      instructor = await seedUser(Role.INSTRUCTOR);
      admin = await seedUser(Role.ADMIN);
      const category = await seedCategory();

      const createRes = await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          title: `Reviewable Course ${randomUUID()}`,
          description: 'x',
          priceCents: 1000,
          categoryId: category.id,
        })
        .expect(201);
      courseId = (createRes.body as CourseResponseBody).id;
      await seedLesson(courseId);
      await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/submit-for-review`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/api/v1/courses/${courseId}/approve`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
    });

    it('starts with an empty review list', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/reviews`)
        .expect(200);
      const body = res.body as ListReviewsResponseBody;
      expect(body.data).toHaveLength(0);
      expect(body.meta.nextCursor).toBeNull();
    });

    it('blocks a student with no purchase/enrollment from reviewing', async () => {
      const student = await seedUser(Role.STUDENT);
      await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/reviews`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ rating: 5 })
        .expect(403);
    });

    it('allows an enrolled student to review, and blocks a duplicate review', async () => {
      const student = await seedUser(Role.STUDENT);
      await seedEnrollment(student.id, courseId);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/reviews`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ rating: 5, comment: 'Excellent!' })
        .expect(201);
      expect((res.body as ReviewResponseBody).rating).toBe(5);

      await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/reviews`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ rating: 3 })
        .expect(409);
    });

    it('cursor-paginates the review list and an admin can remove a review', async () => {
      for (let i = 0; i < 2; i++) {
        const student = await seedUser(Role.STUDENT);
        await seedEnrollment(student.id, courseId);
        await request(app.getHttpServer())
          .post(`/api/v1/courses/${courseId}/reviews`)
          .set('Authorization', `Bearer ${student.accessToken}`)
          .send({ rating: 4 })
          .expect(201);
      }

      const firstPage = await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/reviews`)
        .query({ limit: 2 })
        .expect(200);
      const firstBody = firstPage.body as ListReviewsResponseBody;
      expect(firstBody.data).toHaveLength(2);
      expect(firstBody.meta.nextCursor).toBeTruthy();

      const secondPage = await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/reviews`)
        .query({ limit: 2, cursor: firstBody.meta.nextCursor })
        .expect(200);
      const secondBody = secondPage.body as ListReviewsResponseBody;
      expect(secondBody.data.length).toBeGreaterThanOrEqual(1);
      expect(
        secondBody.data.every(
          (r) => !firstBody.data.some((f) => f.id === r.id),
        ),
      ).toBe(true);

      const reviewToRemove = firstBody.data[0];

      await request(app.getHttpServer())
        .delete(`/api/v1/reviews/${reviewToRemove.id}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(403);

      const removeRes = await request(app.getHttpServer())
        .delete(`/api/v1/reviews/${reviewToRemove.id}`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect((removeRes.body as MessageResponseBody).message).toBeTruthy();

      const auditRow = await prisma.auditLog.findFirst({
        where: {
          action: AuditAction.REVIEW_REMOVED,
          targetId: reviewToRemove.id,
          actorId: admin.id,
        },
      });
      expect(auditRow).not.toBeNull();

      await request(app.getHttpServer())
        .delete(`/api/v1/reviews/${randomUUID()}`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(404);
    });
  });
});
