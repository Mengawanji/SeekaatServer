import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { App } from 'supertest/types';
import cookieParser from 'cookie-parser';
// eslint-disable-next-line @typescript-eslint/no-require-imports -- see src/main.ts: passport's CJS singleton export does not survive ESM-interop imports here.
import passport = require('passport');
import { randomUUID } from 'node:crypto';
import { ChildProcess, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import type { LoggerService } from '@nestjs/common';
import {
  AssetStatus,
  AssetType,
  Role,
  TranscodeJobStatus,
} from '@prisma/client';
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
import { generateTestVideo } from './helpers/generate-test-video';

class NoopMailerService implements IMailerService {
  sendMail(_input: SendMailInput): Promise<void> {
    return Promise.resolve();
  }
}

interface PresignedUrlResponseBody {
  assetId: string;
  uploadUrl: string;
  key: string;
  expiresAt: string;
}

interface AssetResponseBody {
  id: string;
  status: AssetStatus;
  type: AssetType;
}

interface UploadStatusResponseBody {
  assetId: string;
  assetStatus: AssetStatus;
  transcodeJob: {
    status: TranscodeJobStatus;
    attempts: number;
    errorMessage: string | null;
  } | null;
}

interface LessonResponseBody {
  id: string;
  assets: { id: string; status: AssetStatus; playbackUrl: string | null }[];
}

const S3_ENDPOINT = process.env.AWS_S3_ENDPOINT ?? 'http://localhost:4566';
const S3_BUCKET = process.env.AWS_S3_BUCKET ?? 'seekaat-test';
const S3_REGION = process.env.AWS_REGION ?? 'us-east-1';

describe('Uploads (e2e)', () => {
  let app: INestApplication<App>;
  let workerProcess: ChildProcess;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let s3: S3Client;
  let tmpDir: string;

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

    // The worker is spawned as a genuine, separate OS process (not a second
    // in-process Nest application context) — this exactly mirrors the real
    // API/worker process split (coding-standards.md §10), and sidesteps a
    // discovered limitation where `@golevelup/nestjs-rabbitmq`'s consumer
    // discovery does not reliably re-run for a second Nest application
    // booted in the same Node.js process (a test-only concern; production
    // always runs API and worker as separate processes, so this never
    // arises there).
    await startWorkerProcess();

    s3 = new S3Client({
      region: S3_REGION,
      endpoint: S3_ENDPOINT,
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'test',
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'test',
      },
    });
    await ensureBucketExists();

    tmpDir = await mkdtemp(join(tmpdir(), 'uploads-e2e-'));
  }, 30_000);

  afterAll(async () => {
    await app.close();
    await stopWorkerProcess();
    if (tmpDir) {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  function startWorkerProcess(): Promise<void> {
    return new Promise((resolve, reject) => {
      workerProcess = spawn(
        'node',
        [
          '-r',
          'ts-node/register/transpile-only',
          '-r',
          'tsconfig-paths/register',
          'src/worker.main.ts',
        ],
        {
          cwd: process.cwd(),
          env: process.env,
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );

      const timeout = setTimeout(() => {
        reject(new Error('Worker process did not report ready in time'));
      }, 25_000);

      // Accumulate across chunks — the readiness marker can straddle two
      // separate stdout `data` events, so checking each chunk in isolation
      // is unreliable.
      let stdoutBuffer = '';
      workerProcess.stdout?.on('data', (chunk: Buffer) => {
        stdoutBuffer += chunk.toString();
        if (stdoutBuffer.includes('SEEKAAT worker started')) {
          clearTimeout(timeout);
          resolve();
        }
      });
      workerProcess.stderr?.on('data', (chunk: Buffer) => {
        // Surfaced for debugging test failures — the worker process's own
        // stderr isn't otherwise visible in the Jest test output.
        process.stderr.write(`[worker] ${chunk.toString()}`);
      });
      workerProcess.on('error', reject);
      workerProcess.on('exit', (code) => {
        if (code !== null && code !== 0) {
          clearTimeout(timeout);
          reject(new Error(`Worker process exited early with code ${code}`));
        }
      });
    });
  }

  function stopWorkerProcess(): Promise<void> {
    return new Promise((resolve) => {
      if (!workerProcess || workerProcess.killed) {
        resolve();
        return;
      }
      workerProcess.once('exit', () => resolve());
      workerProcess.kill('SIGTERM');
      setTimeout(() => {
        if (!workerProcess.killed) {
          workerProcess.kill('SIGKILL');
        }
        resolve();
      }, 5_000);
    });
  }

  async function ensureBucketExists(): Promise<void> {
    try {
      await s3.send(new HeadBucketCommand({ Bucket: S3_BUCKET }));
    } catch {
      await s3.send(new CreateBucketCommand({ Bucket: S3_BUCKET }));
    }
  }

  async function seedUser(
    role: Role,
  ): Promise<{ id: string; accessToken: string }> {
    const user = await prisma.user.create({
      data: {
        email: `e2e-uploads-${role.toLowerCase()}-${randomUUID()}@example.com`,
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

  async function seedLesson(instructorId: string): Promise<string> {
    const category = await prisma.category.create({
      data: {
        name: `E2E Uploads Category ${randomUUID()}`,
        slug: `e2e-uploads-category-${randomUUID()}`,
      },
    });
    const course = await prisma.course.create({
      data: {
        title: `E2E Uploads Course ${randomUUID()}`,
        slug: `e2e-uploads-course-${randomUUID()}`,
        description: 'x',
        priceCents: 1000,
        categoryId: category.id,
        instructorId,
      },
    });
    const section = await prisma.section.create({
      data: { courseId: course.id, title: 'Section 1', order: 1 },
    });
    const lesson = await prisma.lesson.create({
      data: { sectionId: section.id, title: 'Lesson 1', order: 1 },
    });
    return lesson.id;
  }

  async function putFile(
    uploadUrl: string,
    filePath: string,
    contentType: string,
  ): Promise<void> {
    const body = await readFile(filePath);
    const res = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body,
    });
    if (!res.ok) {
      throw new Error(
        `PUT to presigned URL failed: ${res.status} ${await res.text()}`,
      );
    }
  }

  async function pollStatus(
    assetId: string,
    accessToken: string,
    isDone: (status: UploadStatusResponseBody) => boolean,
    timeoutMs = 30_000,
  ): Promise<UploadStatusResponseBody> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/uploads/${assetId}/status`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      const body = res.body as UploadStatusResponseBody;
      if (isDone(body)) {
        return body;
      }
      if (Date.now() > deadline) {
        throw new Error(
          `Timed out waiting for asset ${assetId} status; last seen: ${JSON.stringify(body)}`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  describe('POST /uploads/presigned-url', () => {
    it('blocks a non-owning instructor', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const otherInstructor = await seedUser(Role.INSTRUCTOR);
      const lessonId = await seedLesson(instructor.id);

      await request(app.getHttpServer())
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .send({
          lessonId,
          type: AssetType.VIDEO,
          mimeType: 'video/mp4',
          sizeBytes: 1000,
        })
        .expect(403);
    });

    it('rejects a non-existent lesson', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      await request(app.getHttpServer())
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          lessonId: randomUUID(),
          type: AssetType.VIDEO,
          mimeType: 'video/mp4',
          sizeBytes: 1000,
        })
        .expect(404);
    });

    it('rejects a disallowed mimeType for the declared type', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const lessonId = await seedLesson(instructor.id);

      await request(app.getHttpServer())
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          lessonId,
          type: AssetType.VIDEO,
          mimeType: 'application/zip',
          sizeBytes: 1000,
        })
        .expect(422);
    });

    it('rejects a sizeBytes over the type limit', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const lessonId = await seedLesson(instructor.id);

      await request(app.getHttpServer())
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          lessonId,
          type: AssetType.PDF,
          mimeType: 'application/pdf',
          sizeBytes: 100 * 1024 * 1024,
        })
        .expect(422);
    });

    it('issues a presigned URL with a bounded, short expiry (exit criterion: signed URLs expire correctly)', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const lessonId = await seedLesson(instructor.id);

      const res = await request(app.getHttpServer())
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          lessonId,
          type: AssetType.VIDEO,
          mimeType: 'video/mp4',
          sizeBytes: 1000,
        })
        .expect(201);

      const body = res.body as PresignedUrlResponseBody;
      expect(body.assetId).toBeTruthy();
      expect(body.uploadUrl).toContain(body.key);
      const url = new URL(body.uploadUrl);
      // SigV4 presigned URLs carry their own bounded TTL as a query param.
      expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
      expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('POST /uploads/:assetId/complete — non-video goes straight to READY', () => {
    it('marks a PDF asset READY with no TranscodeJob', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const otherInstructor = await seedUser(Role.INSTRUCTOR);
      const lessonId = await seedLesson(instructor.id);

      const presignRes = await request(app.getHttpServer())
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          lessonId,
          type: AssetType.PDF,
          mimeType: 'application/pdf',
          sizeBytes: 1000,
        })
        .expect(201);
      const { assetId, uploadUrl } =
        presignRes.body as PresignedUrlResponseBody;

      const pdfPath = join(tmpDir, `${randomUUID()}.pdf`);
      await writeFile(pdfPath, '%PDF-1.4 test');
      await putFile(uploadUrl, pdfPath, 'application/pdf');

      await request(app.getHttpServer())
        .post(`/api/v1/uploads/${assetId}/complete`)
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .expect(403);

      const completeRes = await request(app.getHttpServer())
        .post(`/api/v1/uploads/${assetId}/complete`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);
      expect((completeRes.body as AssetResponseBody).status).toBe(
        AssetStatus.READY,
      );

      await request(app.getHttpServer())
        .post(`/api/v1/uploads/${assetId}/complete`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(409);

      const statusRes = await request(app.getHttpServer())
        .get(`/api/v1/uploads/${assetId}/status`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);
      const statusBody = statusRes.body as UploadStatusResponseBody;
      expect(statusBody.assetStatus).toBe(AssetStatus.READY);
      expect(statusBody.transcodeJob).toBeNull();
    });

    it('returns 404 for a non-existent asset', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      await request(app.getHttpServer())
        .get(`/api/v1/uploads/${randomUUID()}/status`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(404);
    });
  });

  describe('video transcode pipeline (exit criterion: PENDING → PROCESSING → READY end-to-end)', () => {
    it('transcodes a real uploaded video through the full pipeline and lessons can play it back', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const lessonId = await seedLesson(instructor.id);

      const presignRes = await request(app.getHttpServer())
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          lessonId,
          type: AssetType.VIDEO,
          mimeType: 'video/mp4',
          sizeBytes: 5_000_000,
        })
        .expect(201);
      const { assetId, uploadUrl } =
        presignRes.body as PresignedUrlResponseBody;

      const videoPath = join(tmpDir, `${randomUUID()}.mp4`);
      await generateTestVideo(videoPath, 2);
      await putFile(uploadUrl, videoPath, 'video/mp4');

      const completeRes = await request(app.getHttpServer())
        .post(`/api/v1/uploads/${assetId}/complete`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);
      expect((completeRes.body as AssetResponseBody).status).toBe(
        AssetStatus.PROCESSING,
      );

      const finalStatus = await pollStatus(
        assetId,
        instructor.accessToken,
        (s) =>
          s.assetStatus === AssetStatus.READY ||
          s.assetStatus === AssetStatus.FAILED,
      );
      expect(finalStatus.assetStatus).toBe(AssetStatus.READY);
      expect(finalStatus.transcodeJob?.status).toBe(
        TranscodeJobStatus.COMPLETED,
      );

      const lesson = await prisma.lesson.findUniqueOrThrow({
        where: { id: lessonId },
      });
      expect(lesson.durationSec).toBeGreaterThanOrEqual(1);

      const lessonRes = await request(app.getHttpServer())
        .get(`/api/v1/lessons/${lessonId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);
      const lessonBody = lessonRes.body as LessonResponseBody;
      const asset = lessonBody.assets.find((a) => a.id === assetId);
      expect(asset?.status).toBe(AssetStatus.READY);
      expect(asset?.playbackUrl).toBeTruthy();
      expect(asset?.playbackUrl).toContain('Signature=');
    }, 60_000);

    it('retries on failure and eventually marks the job permanently FAILED (bounded retry + DLQ)', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const lessonId = await seedLesson(instructor.id);

      const presignRes = await request(app.getHttpServer())
        .post('/api/v1/uploads/presigned-url')
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          lessonId,
          type: AssetType.VIDEO,
          mimeType: 'video/mp4',
          sizeBytes: 1000,
        })
        .expect(201);
      const { assetId, uploadUrl } =
        presignRes.body as PresignedUrlResponseBody;

      // A valid `ftyp` box header (so it passes the magic-byte check on
      // /complete) followed by garbage — ffprobe/ffmpeg will still fail to
      // parse it as a real video, forcing the bounded-retry-then-terminal-
      // FAILED path.
      const garbagePath = join(tmpDir, `${randomUUID()}-garbage.mp4`);
      const fakeMp4Header = Buffer.from([
        0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
      ]);
      await writeFile(
        garbagePath,
        Buffer.concat([
          fakeMp4Header,
          Buffer.from('this is not a real video file'),
        ]),
      );
      await putFile(uploadUrl, garbagePath, 'video/mp4');

      await request(app.getHttpServer())
        .post(`/api/v1/uploads/${assetId}/complete`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);

      const finalStatus = await pollStatus(
        assetId,
        instructor.accessToken,
        (s) => s.assetStatus === AssetStatus.FAILED,
        45_000,
      );
      expect(finalStatus.assetStatus).toBe(AssetStatus.FAILED);
      expect(finalStatus.transcodeJob?.status).toBe(TranscodeJobStatus.FAILED);
      expect(finalStatus.transcodeJob?.attempts).toBeGreaterThanOrEqual(1);
      expect(finalStatus.transcodeJob?.errorMessage).toBeTruthy();
    }, 60_000);
  });
});
