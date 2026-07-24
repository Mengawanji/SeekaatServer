import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { App } from 'supertest/types';
import cookieParser from 'cookie-parser';
// eslint-disable-next-line @typescript-eslint/no-require-imports -- see src/main.ts: passport's CJS singleton export does not survive ESM-interop imports here.
import passport = require('passport');
import { randomUUID } from 'node:crypto';
import { ChildProcess, spawn } from 'node:child_process';
import type { Server } from 'node:http';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import type { LoggerService } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/config/app-config.service';
import { HttpExceptionFilter } from '../src/filters/http-exception.filter';
import { PrismaService } from '../src/database/prisma/prisma.service';
import {
  IMailerService,
  MAILER_SERVICE,
  SendMailInput,
} from '../src/modules/auth/infrastructure/external/mailer/mailer.interface';
import {
  EMBEDDING_PROVIDER,
  IEmbeddingProvider,
} from '../src/modules/ai/infrastructure/external/embedding/embedding-provider.interface';
import {
  CHAT_COMPLETION_PROVIDER,
  GenerateAnswerInput,
  GeneratedAnswer,
  IChatCompletionProvider,
} from '../src/modules/ai/infrastructure/external/llm/chat-completion-provider.interface';
import { GenerateAnswerCommand } from '../src/modules/ai/application/commands/generate-answer/generate-answer.command';
import { startFakeOpenAiEmbeddingsServer } from './helpers/fake-openai-embeddings-server';
import { deterministicEmbedding } from './helpers/deterministic-embedding';

class NoopMailerService implements IMailerService {
  sendMail(_input: SendMailInput): Promise<void> {
    return Promise.resolve();
  }
}

/** In-process fake for the API app — `GenerateAnswerCommandHandler` runs here, never the worker. */
class FakeEmbeddingProvider implements IEmbeddingProvider {
  embed(texts: string[]): Promise<number[][]> {
    return Promise.resolve(texts.map((text) => deterministicEmbedding(text)));
  }
}

class FakeChatCompletionProvider implements IChatCompletionProvider {
  generateAnswer(input: GenerateAnswerInput): Promise<GeneratedAnswer> {
    input.onToken('Unused in this suite.');
    return Promise.resolve({
      answer: 'Unused in this suite.',
      confidence: 9,
      needsEscalation: false,
    });
  }
}

interface LessonResponseBody {
  id: string;
}

interface SectionResponseBody {
  id: string;
}

interface KnowledgeChunkRow {
  id: string;
  chunkText: string;
}

/**
 * implementation-plan.md's Phase 10 exit criteria, verbatim: "a question
 * with no matching lesson content in the vector store reliably triggers
 * escalation (not a hallucinated confident answer); re-embedding after a
 * lesson edit measurably changes retrieval results in a test fixture."
 */
describe('AI (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let commandBus: CommandBus;
  let workerProcess: ChildProcess;
  let fakeEmbeddingsServer: Server;

  beforeAll(async () => {
    const { server, url } = await startFakeOpenAiEmbeddingsServer();
    fakeEmbeddingsServer = server;
    // Read by the `openai` SDK itself as its base URL default — see
    // `fake-openai-embeddings-server.ts`'s doc comment for why the spawned
    // worker process (unlike this in-process API app) needs this instead of
    // a direct `.overrideProvider()`.
    process.env.OPENAI_BASE_URL = url;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MAILER_SERVICE)
      .useValue(new NoopMailerService())
      .overrideProvider(EMBEDDING_PROVIDER)
      .useValue(new FakeEmbeddingProvider())
      .overrideProvider(CHAT_COMPLETION_PROVIDER)
      .useValue(new FakeChatCompletionProvider())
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
    commandBus = app.get(CommandBus);

    await startWorkerProcess();
  }, 30_000);

  afterAll(async () => {
    await app.close();
    await stopWorkerProcess();
    await new Promise<void>((resolve) =>
      fakeEmbeddingsServer.close(() => resolve()),
    );
  });

  // Mirrors `uploads.e2e-spec.ts`'s `startWorkerProcess`/`stopWorkerProcess`
  // exactly — see its doc comment for why the worker is a genuine separate
  // OS process rather than a second in-process Nest application context.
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

      let stdoutBuffer = '';
      workerProcess.stdout?.on('data', (chunk: Buffer) => {
        stdoutBuffer += chunk.toString();
        if (stdoutBuffer.includes('SEEKAAT worker started')) {
          clearTimeout(timeout);
          resolve();
        }
      });
      workerProcess.stderr?.on('data', (chunk: Buffer) => {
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

  async function seedUser(
    role: Role,
  ): Promise<{ id: string; accessToken: string }> {
    const user = await prisma.user.create({
      data: {
        email: `e2e-ai-${role.toLowerCase()}-${randomUUID()}@example.com`,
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
        name: `E2E AI Category ${randomUUID()}`,
        slug: `e2e-ai-category-${randomUUID()}`,
      },
    });
    const course = await prisma.course.create({
      data: {
        title: `E2E AI Course ${randomUUID()}`,
        slug: `e2e-ai-course-${randomUUID()}`,
        description: 'x',
        priceCents: 1000,
        categoryId: category.id,
        instructorId,
      },
    });
    return course.id;
  }

  async function findChunksForLesson(
    lessonId: string,
  ): Promise<KnowledgeChunkRow[]> {
    return prisma.$queryRaw<KnowledgeChunkRow[]>`
      SELECT id, "chunkText" FROM knowledge_chunks WHERE "lessonId" = ${lessonId}
    `;
  }

  async function waitForChunkText(
    lessonId: string,
    excludeText: string | undefined,
    timeoutMs = 20_000,
  ): Promise<string> {
    const start = Date.now();
    for (;;) {
      const rows = await findChunksForLesson(lessonId);
      const match = rows.find((row) => row.chunkText !== excludeText);
      if (match) {
        return match.chunkText;
      }
      if (Date.now() - start > timeoutMs) {
        throw new Error(
          `Timed out waiting for a re-embedded chunk for lesson ${lessonId}`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  describe('exit criterion: no matching lesson content reliably escalates', () => {
    it('escalates without ever calling the LLM when the course has no lessons at all', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const courseId = await seedCourse(instructor.id);
      const onToken = jest.fn();

      const result = await commandBus.execute(
        new GenerateAnswerCommand(
          courseId,
          'What is a closure?',
          undefined,
          onToken,
        ),
      );

      expect(result.needsEscalation).toBe(true);
      expect(result.confidence).toBe(0);
      expect(result.retrievedChunkIds).toEqual([]);
      expect(onToken).toHaveBeenCalledTimes(1);
    });
  });

  describe('exit criterion: re-embedding after a lesson edit measurably changes retrieval results', () => {
    it('replaces the stored KnowledgeChunk content end-to-end via the real LessonContentUpdatedEvent -> embedding-worker pipeline', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const courseId = await seedCourse(instructor.id);
      const sectionRes = await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseId}/sections`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ title: 'Section', order: 1 })
        .expect(201);
      const sectionId = (sectionRes.body as SectionResponseBody).id;

      const lessonRes = await request(app.getHttpServer())
        .post(`/api/v1/sections/${sectionId}/lessons`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({
          title: 'Fruit',
          order: 1,
          textContent: 'This lesson is about apples.',
        })
        .expect(201);
      const lessonId = (lessonRes.body as LessonResponseBody).id;

      const originalChunkText = await waitForChunkText(lessonId, undefined);
      expect(originalChunkText).toContain('apples');

      await request(app.getHttpServer())
        .patch(`/api/v1/lessons/${lessonId}`)
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .send({ textContent: 'This lesson is now about oranges instead.' })
        .expect(200);

      const updatedChunkText = await waitForChunkText(
        lessonId,
        originalChunkText,
      );

      expect(updatedChunkText).toContain('oranges');
      expect(updatedChunkText).not.toBe(originalChunkText);
    }, 30_000);
  });
});
