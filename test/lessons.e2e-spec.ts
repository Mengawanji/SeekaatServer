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
  AssetStatus,
  AssetType,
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

interface SectionResponseBody {
  id: string;
  courseId: string;
  title: string;
  order: number;
}

interface AssetResponseBody {
  id: string;
  type: AssetType;
  status: AssetStatus;
  playbackUrl: string | null;
}

interface LessonResponseBody {
  id: string;
  sectionId: string;
  title: string;
  order: number;
  textContent: string | null;
  isPreview: boolean;
  assets: AssetResponseBody[];
}

interface MessageResponseBody {
  message: string;
}

interface CurriculumLessonBody {
  id: string;
  title: string;
  order: number;
  isPreview: boolean;
  durationSec: number | null;
  locked: boolean;
}

interface CurriculumResponseBody {
  sections: {
    id: string;
    title: string;
    order: number;
    lessons: CurriculumLessonBody[];
  }[];
}

describe('Lessons (e2e)', () => {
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
        email: `e2e-lessons-${role.toLowerCase()}-${randomUUID()}@example.com`,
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

  async function seedCourse(instructorId: string): Promise<string> {
    const category = await prisma.category.create({
      data: {
        name: `E2E Lessons Category ${randomUUID()}`,
        slug: `e2e-lessons-category-${randomUUID()}`,
      },
    });
    const course = await prisma.course.create({
      data: {
        title: `E2E Lessons Course ${randomUUID()}`,
        slug: `e2e-lessons-course-${randomUUID()}`,
        description: 'x',
        priceCents: 1000,
        categoryId: category.id,
        instructorId,
      },
    });
    return course.id;
  }

  async function seedEnrollment(
    studentId: string,
    courseId: string,
  ): Promise<void> {
    const purchase = await prisma.purchase.create({
      data: {
        studentId,
        courseId,
        amountCents: 1000,
        status: PurchaseStatus.COMPLETED,
      },
    });
    await prisma.enrollment.create({
      data: { studentId, courseId, purchaseId: purchase.id },
    });
  }

  describe('sections: create -> update -> delete (ownership-checked)', () => {
    let instructor: { id: string; accessToken: string };
    let otherInstructor: { id: string; accessToken: string };
    let courseId: string;
    let sectionId: string;

    beforeAll(async () => {
      instructor = await seedUser(Role.INSTRUCTOR);
      otherInstructor = await seedUser(Role.INSTRUCTOR);
      courseId = await seedCourse(instructor.id);
    });

    it('blocks a non-owning instructor from creating a section', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/sections`)
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .send({ title: 'Should fail' })
        .expect(403);
    });

    it('rejects section creation under a non-existent course', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/courses/${randomUUID()}/sections`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Should fail' })
        .expect(404);
    });

    it('creates a section with an auto-assigned order', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/sections`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Getting Started' })
        .expect(201);

      const body = res.body as SectionResponseBody;
      expect(body.title).toBe('Getting Started');
      expect(body.order).toBe(1);
      sectionId = body.id;
    });

    it('appends a second section at order 2', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/sections`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Advanced Topics' })
        .expect(201);

      expect((res.body as SectionResponseBody).order).toBe(2);
    });

    it('blocks a non-owning instructor from updating the section', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/sections/${sectionId}`)
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .send({ title: 'Hijacked' })
        .expect(403);
    });

    it('lets the owning instructor update the section', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/sections/${sectionId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Getting Started (Updated)' })
        .expect(200);
      expect((res.body as SectionResponseBody).title).toBe(
        'Getting Started (Updated)',
      );
    });

    it('blocks a non-owning instructor from deleting the section', async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/sections/${sectionId}`)
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .expect(403);
    });

    it('deletes the section (cascading to its lessons) when owned by the caller', async () => {
      const lessonRes = await request(app.getHttpServer())
        .post(`/api/v1/sections/${sectionId}/lessons`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Temp lesson' })
        .expect(201);
      const lessonId = (lessonRes.body as LessonResponseBody).id;

      await request(app.getHttpServer())
        .delete(`/api/v1/sections/${sectionId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);

      const remainingLesson = await prisma.lesson.findUnique({
        where: { id: lessonId },
      });
      expect(remainingLesson).toBeNull();
    });
  });

  describe('lessons: contentHash + LessonContentUpdatedEvent exit criterion', () => {
    let instructor: { id: string; accessToken: string };
    let otherInstructor: { id: string; accessToken: string };
    let courseId: string;
    let sectionId: string;
    let lessonId: string;

    beforeAll(async () => {
      instructor = await seedUser(Role.INSTRUCTOR);
      otherInstructor = await seedUser(Role.INSTRUCTOR);
      courseId = await seedCourse(instructor.id);
      const sectionRes = await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/sections`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Section' })
        .expect(201);
      sectionId = (sectionRes.body as SectionResponseBody).id;
    });

    it('blocks a non-owning instructor from creating a lesson', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/sections/${sectionId}/lessons`)
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .send({ title: 'Should fail' })
        .expect(403);
    });

    it('creates a lesson, computing an initial contentHash', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/sections/${sectionId}/lessons`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'What is TypeScript?', textContent: 'Original content' })
        .expect(201);

      const body = res.body as LessonResponseBody;
      expect(body.textContent).toBe('Original content');
      lessonId = body.id;

      const stored = await prisma.lesson.findUniqueOrThrow({
        where: { id: lessonId },
      });
      expect(stored.contentHash).toBeTruthy();
    });

    it('does not change contentHash when a PATCH omits textContent', async () => {
      const before = await prisma.lesson.findUniqueOrThrow({
        where: { id: lessonId },
      });

      await request(app.getHttpServer())
        .patch(`/api/v1/lessons/${lessonId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'What is TypeScript? (renamed)' })
        .expect(200);

      const after = await prisma.lesson.findUniqueOrThrow({
        where: { id: lessonId },
      });
      expect(after.contentHash).toBe(before.contentHash);
      expect(after.title).toBe('What is TypeScript? (renamed)');
    });

    it('does not change contentHash when textContent is resubmitted unchanged (exit criterion)', async () => {
      const before = await prisma.lesson.findUniqueOrThrow({
        where: { id: lessonId },
      });

      await request(app.getHttpServer())
        .patch(`/api/v1/lessons/${lessonId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ textContent: 'Original content' })
        .expect(200);

      const after = await prisma.lesson.findUniqueOrThrow({
        where: { id: lessonId },
      });
      expect(after.contentHash).toBe(before.contentHash);
    });

    it('changes contentHash exactly when textContent actually changes (exit criterion)', async () => {
      const before = await prisma.lesson.findUniqueOrThrow({
        where: { id: lessonId },
      });

      await request(app.getHttpServer())
        .patch(`/api/v1/lessons/${lessonId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ textContent: 'Meaningfully different content' })
        .expect(200);

      const after = await prisma.lesson.findUniqueOrThrow({
        where: { id: lessonId },
      });
      expect(after.contentHash).not.toBe(before.contentHash);
    });

    it('blocks a non-owning instructor from updating or deleting the lesson', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/lessons/${lessonId}`)
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .send({ title: 'Hijacked' })
        .expect(403);

      await request(app.getHttpServer())
        .delete(`/api/v1/lessons/${lessonId}`)
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .expect(403);
    });

    it('deletes the lesson when owned by the caller', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/lessons/${lessonId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);
      expect((res.body as MessageResponseBody).message).toBeTruthy();

      const stored = await prisma.lesson.findUnique({
        where: { id: lessonId },
      });
      expect(stored).toBeNull();
    });
  });

  describe('GET /lessons/:id visibility (exit criterion: enrolled-or-preview access)', () => {
    let instructor: { id: string; accessToken: string };
    let courseId: string;
    let previewLessonId: string;
    let gatedLessonId: string;

    beforeAll(async () => {
      instructor = await seedUser(Role.INSTRUCTOR);
      courseId = await seedCourse(instructor.id);
      const sectionRes = await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/sections`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Section' })
        .expect(201);
      const sectionId = (sectionRes.body as SectionResponseBody).id;

      const previewRes = await request(app.getHttpServer())
        .post(`/api/v1/sections/${sectionId}/lessons`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          title: 'Free Preview',
          textContent: 'preview body',
          isPreview: true,
        })
        .expect(201);
      previewLessonId = (previewRes.body as LessonResponseBody).id;

      const gatedRes = await request(app.getHttpServer())
        .post(`/api/v1/sections/${sectionId}/lessons`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Gated Lesson', textContent: 'gated body' })
        .expect(201);
      gatedLessonId = (gatedRes.body as LessonResponseBody).id;
    });

    it('allows anonymous access to a preview lesson', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/lessons/${previewLessonId}`)
        .expect(200);
      expect((res.body as LessonResponseBody).textContent).toBe('preview body');
    });

    it('denies anonymous access to a non-preview lesson', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/lessons/${gatedLessonId}`)
        .expect(403);
    });

    it('denies an authenticated but unenrolled student', async () => {
      const student = await seedUser(Role.STUDENT);
      await request(app.getHttpServer())
        .get(`/api/v1/lessons/${gatedLessonId}`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(403);
    });

    it('allows an enrolled student', async () => {
      const student = await seedUser(Role.STUDENT);
      await seedEnrollment(student.id, courseId);

      const res = await request(app.getHttpServer())
        .get(`/api/v1/lessons/${gatedLessonId}`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);
      expect((res.body as LessonResponseBody).textContent).toBe('gated body');
    });

    it('allows the owning instructor and an admin regardless of enrollment', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/lessons/${gatedLessonId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);

      const admin = await seedUser(Role.ADMIN);
      await request(app.getHttpServer())
        .get(`/api/v1/lessons/${gatedLessonId}`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
    });

    it('returns a non-null signed playbackUrl for a READY asset with a processedKey', async () => {
      await prisma.asset.create({
        data: {
          lessonId: gatedLessonId,
          type: AssetType.VIDEO,
          status: AssetStatus.READY,
          originalKey: `uploads/${randomUUID()}/raw.mp4`,
          processedKey: `hls/${randomUUID()}/master.m3u8`,
          mimeType: 'video/mp4',
          sizeBytes: 123456,
        },
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/lessons/${gatedLessonId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);

      const body = res.body as LessonResponseBody;
      expect(body.assets).toHaveLength(1);
      expect(body.assets[0].status).toBe(AssetStatus.READY);
      expect(body.assets[0].playbackUrl).toBeTruthy();
      expect(body.assets[0].playbackUrl).toContain('Signature=');
    });

    it('returns 404 for a non-existent lesson', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/lessons/${randomUUID()}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(404);
    });
  });

  describe('GET /courses/:courseId/curriculum', () => {
    let instructor: { id: string; accessToken: string };
    let courseId: string;
    let sectionOneId: string;
    let sectionTwoId: string;
    let previewLessonId: string;
    let gatedLessonId: string;

    beforeAll(async () => {
      instructor = await seedUser(Role.INSTRUCTOR);
      courseId = await seedCourse(instructor.id);

      const sectionTwoRes = await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/sections`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Advanced', order: 2 })
        .expect(201);
      sectionTwoId = (sectionTwoRes.body as SectionResponseBody).id;

      const sectionOneRes = await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/sections`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Basics', order: 1 })
        .expect(201);
      sectionOneId = (sectionOneRes.body as SectionResponseBody).id;

      const previewRes = await request(app.getHttpServer())
        .post(`/api/v1/sections/${sectionOneId}/lessons`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Free Preview', isPreview: true })
        .expect(201);
      previewLessonId = (previewRes.body as LessonResponseBody).id;

      const gatedRes = await request(app.getHttpServer())
        .post(`/api/v1/sections/${sectionTwoId}/lessons`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Gated Lesson' })
        .expect(201);
      gatedLessonId = (gatedRes.body as LessonResponseBody).id;
    });

    it('returns 404 for a DRAFT course to an anonymous caller (does not confirm existence)', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/curriculum`)
        .expect(404);
    });

    it('returns 404 for a DRAFT course to an unrelated student', async () => {
      const student = await seedUser(Role.STUDENT);
      await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/curriculum`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(404);
    });

    it('lets the owning instructor see the full tree, sections/lessons in order, nothing locked', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/curriculum`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);

      const body = res.body as CurriculumResponseBody;
      expect(body.sections.map((s) => s.id)).toEqual([
        sectionOneId,
        sectionTwoId,
      ]);
      expect(body.sections[0].lessons.map((l) => l.id)).toEqual([
        previewLessonId,
      ]);
      expect(body.sections[1].lessons.map((l) => l.id)).toEqual([
        gatedLessonId,
      ]);
      expect(body.sections[1].lessons[0].locked).toBe(false);
    });

    describe('once PUBLISHED', () => {
      beforeAll(async () => {
        await prisma.course.update({
          where: { id: courseId },
          data: { status: CourseStatus.PUBLISHED },
        });
      });

      it('is visible to an anonymous caller, with the non-preview lesson locked', async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/courses/${courseId}/curriculum`)
          .expect(200);

        const body = res.body as CurriculumResponseBody;
        const previewLesson = body.sections[0].lessons[0];
        const gatedLesson = body.sections[1].lessons[0];
        expect(previewLesson.locked).toBe(false);
        expect(gatedLesson.locked).toBe(true);
        // Title/order stay visible even locked — only content requires GET /lessons/:id.
        expect(gatedLesson.title).toBe('Gated Lesson');
      });

      it('unlocks the gated lesson for an enrolled student', async () => {
        const student = await seedUser(Role.STUDENT);
        await seedEnrollment(student.id, courseId);

        const res = await request(app.getHttpServer())
          .get(`/api/v1/courses/${courseId}/curriculum`)
          .set('Authorization', `Bearer ${student.accessToken}`)
          .expect(200);

        const body = res.body as CurriculumResponseBody;
        expect(body.sections[1].lessons[0].locked).toBe(false);
      });

      it('keeps the gated lesson locked for an unenrolled student', async () => {
        const student = await seedUser(Role.STUDENT);

        const res = await request(app.getHttpServer())
          .get(`/api/v1/courses/${courseId}/curriculum`)
          .set('Authorization', `Bearer ${student.accessToken}`)
          .expect(200);

        const body = res.body as CurriculumResponseBody;
        expect(body.sections[1].lessons[0].locked).toBe(true);
      });

      it('unlocks everything for an admin regardless of enrollment', async () => {
        const admin = await seedUser(Role.ADMIN);

        const res = await request(app.getHttpServer())
          .get(`/api/v1/courses/${courseId}/curriculum`)
          .set('Authorization', `Bearer ${admin.accessToken}`)
          .expect(200);

        const body = res.body as CurriculumResponseBody;
        expect(body.sections[1].lessons[0].locked).toBe(false);
      });
    });

    it('returns 404 for a non-existent course', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/courses/${randomUUID()}/curriculum`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(404);
    });
  });
});
