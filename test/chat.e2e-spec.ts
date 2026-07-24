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
import type Redis from 'ioredis';
import { io, Socket as ClientSocket } from 'socket.io-client';
import { EscalationStatus, PurchaseStatus, Role } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/config/app-config.service';
import { HttpExceptionFilter } from '../src/filters/http-exception.filter';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { REDIS_CLIENT } from '../src/database/redis/redis.constants';
import { RedisIoAdapter } from '../src/websocket/redis-io.adapter';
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

class NoopMailerService implements IMailerService {
  sendMail(_input: SendMailInput): Promise<void> {
    return Promise.resolve();
  }
}

/** Fixed vector for every input — this suite controls relevance entirely via `FakeChatCompletionProvider`/seeded chunk vectors, not real semantic embedding math. */
const FIXED_QUERY_VECTOR = new Array<number>(3072).fill(0.1);

class FakeEmbeddingProvider implements IEmbeddingProvider {
  embed(texts: string[]): Promise<number[][]> {
    return Promise.resolve(texts.map(() => FIXED_QUERY_VECTOR));
  }
}

/**
 * Stands in for the real OpenAI chat completion client (module-checklist.md:
 * external clients "mockable via interface") — returns a fixed, controllable
 * `{answer, confidence, needsEscalation}` and streams that answer via
 * `onToken` in one shot, enough to exercise the real
 * `chat -> ai` command-bus integration (dependency-graph.md) and
 * `message:chunk`/`message:complete` delivery without a real OpenAI call.
 */
class FakeChatCompletionProvider implements IChatCompletionProvider {
  generateAnswer(input: GenerateAnswerInput): Promise<GeneratedAnswer> {
    const answer = 'A closure captures variables from its enclosing scope.';
    input.onToken(answer);
    return Promise.resolve({ answer, confidence: 9, needsEscalation: false });
  }
}

const INSTANCE_A_PORT = 3101;
const INSTANCE_B_PORT = 3102;

interface ConversationResponseBody {
  id: string;
  courseId: string;
  status: string;
}

interface ListMessagesResponseBody {
  data: { id: string; role: string; content: string }[];
  meta: { nextCursor: string | null };
}

interface EscalationResponseBody {
  id: string;
  status: EscalationStatus;
  instructorAnswer: string | null;
}

interface ListEscalationsResponseBody {
  data: EscalationResponseBody[];
  meta: { total: number };
}

describe('Chat (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;

  async function buildApp(port: number): Promise<INestApplication<App>> {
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

    const instance =
      moduleFixture.createNestApplication<INestApplication<App>>();
    instance.setGlobalPrefix('api/v1', {
      exclude: ['health/live', 'health/ready'],
    });
    instance.use(cookieParser());
    instance.use(passport.initialize());
    instance.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    const logger = instance.get<LoggerService>(WINSTON_MODULE_NEST_PROVIDER);
    const appConfig = instance.get(AppConfigService);
    instance.useGlobalFilters(
      new HttpExceptionFilter(logger, appConfig.isProduction),
    );

    // Same Redis-adapter wiring as main.ts — the whole point of this suite's
    // two-instance test is to prove room broadcasts relay across instances
    // via Redis pub/sub, not just within one process's in-memory adapter.
    const redisClient = instance.get<Redis>(REDIS_CLIENT);
    const redisIoAdapter = new RedisIoAdapter(instance, redisClient);
    redisIoAdapter.connectToRedis();
    instance.useWebSocketAdapter(redisIoAdapter);

    await instance.init();
    await instance.listen(port);
    return instance;
  }

  beforeAll(async () => {
    app = await buildApp(INSTANCE_A_PORT);
    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
  }, 30_000);

  afterAll(async () => {
    await app.close();
  });

  async function seedUser(
    role: Role,
  ): Promise<{ id: string; accessToken: string }> {
    const user = await prisma.user.create({
      data: {
        email: `e2e-chat-${role.toLowerCase()}-${randomUUID()}@example.com`,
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

  async function seedEnrolledCourse(studentId: string): Promise<{
    courseId: string;
    instructor: { id: string; accessToken: string };
  }> {
    const instructor = await seedUser(Role.INSTRUCTOR);
    const category = await prisma.category.create({
      data: {
        name: `E2E Chat Category ${randomUUID()}`,
        slug: `e2e-chat-category-${randomUUID()}`,
      },
    });
    const course = await prisma.course.create({
      data: {
        title: `E2E Chat Course ${randomUUID()}`,
        slug: `e2e-chat-course-${randomUUID()}`,
        description: 'x',
        priceCents: 1000,
        categoryId: category.id,
        instructorId: instructor.id,
        status: 'PUBLISHED',
      },
    });
    const purchase = await prisma.purchase.create({
      data: {
        studentId,
        courseId: course.id,
        amountCents: 1000,
        status: PurchaseStatus.COMPLETED,
      },
    });
    await prisma.enrollment.create({
      data: { studentId, courseId: course.id, purchaseId: purchase.id },
    });
    return { courseId: course.id, instructor };
  }

  /**
   * Seeds a lesson with one `KnowledgeChunk` whose embedding is
   * `FIXED_QUERY_VECTOR` — since `FakeEmbeddingProvider` returns that same
   * vector for any question, the retrieval similarity is ~1.0 (well above
   * `MIN_SIMILARITY_THRESHOLD`), deterministically routing the "no
   * escalation" path without depending on real semantic embedding math.
   * Raw SQL, not `prisma.knowledgeChunk.create()`: `embedding` is
   * `Unsupported("halfvec(3072)")` (see `KnowledgeChunkRepository`'s
   * identical note).
   */
  async function seedKnowledgeChunk(courseId: string): Promise<void> {
    const section = await prisma.section.create({
      data: { courseId, title: 'Section', order: 1 },
    });
    const lesson = await prisma.lesson.create({
      data: {
        sectionId: section.id,
        title: 'Closures',
        order: 1,
        textContent: 'A closure captures variables from its enclosing scope.',
      },
    });
    const vectorLiteral = `[${FIXED_QUERY_VECTOR.join(',')}]`;
    await prisma.$executeRaw`
      INSERT INTO knowledge_chunks
        (id, "lessonId", "sourceType", "sourceId", "chunkText", "chunkIndex", embedding, "createdAt")
      VALUES (
        ${randomUUID()},
        ${lesson.id},
        'LESSON_CONTENT'::"KnowledgeSourceType",
        ${lesson.id},
        'A closure captures variables from its enclosing scope.',
        0,
        ${vectorLiteral}::halfvec,
        now()
      )
    `;
  }

  function connectSocket(
    port: number,
    accessToken: string,
  ): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const socket = io(`http://localhost:${port}/chat`, {
        auth: { token: accessToken },
        transports: ['websocket'],
        forceNew: true,
        // Without this, socket.io-client keeps a reconnection timer alive
        // indefinitely after any disconnect (including the deliberate ones
        // this suite triggers), which was observed to keep the whole Jest
        // process from exiting even after every test passed.
        reconnection: false,
      });
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  }

  function waitForEvent<T>(
    socket: ClientSocket,
    event: string,
    timeoutMs = 10_000,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Timed out waiting for "${event}"`)),
        timeoutMs,
      );
      socket.once(event, (payload: T) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });
  }

  describe('GET /courses/:id/conversation', () => {
    it('returns 403 for a non-enrolled student', async () => {
      const student = await seedUser(Role.STUDENT);
      const { courseId } = await seedEnrolledCourse(
        (await seedUser(Role.STUDENT)).id,
      );

      await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/conversation`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(403);
    });

    it('returns 404 for a non-existent course', async () => {
      const student = await seedUser(Role.STUDENT);
      await request(app.getHttpServer())
        .get(`/api/v1/courses/${randomUUID()}/conversation`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(404);
    });

    it('gets-or-creates the conversation for an enrolled student, idempotently', async () => {
      const student = await seedUser(Role.STUDENT);
      const { courseId } = await seedEnrolledCourse(student.id);

      const first = await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/conversation`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);
      const second = await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/conversation`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);

      expect((first.body as ConversationResponseBody).id).toBe(
        (second.body as ConversationResponseBody).id,
      );
    });
  });

  describe('WebSocket /chat namespace (single instance)', () => {
    it('disconnects a connection with no auth token', async () => {
      // Socket.IO's transport-level handshake always completes (and fires
      // the client's own `connect` event) before Nest's gateway-level
      // `handleConnection` hook can run and reject it — `ChatGateway`'s auth
      // check therefore shows up as an immediate server-forced `disconnect`
      // right after `connect`, not a `connect_error`/absent `connect`.
      const disconnectReason = await new Promise((resolve, reject) => {
        const socket = io(`http://localhost:${INSTANCE_A_PORT}/chat`, {
          transports: ['websocket'],
          forceNew: true,
          reconnection: false,
        });
        socket.once('connect_error', (err) => reject(err));
        socket.once('disconnect', (reason) => resolve(reason));
      });

      expect(disconnectReason).toBeTruthy();
    });

    it('conversation:join acks conversation:joined, and message:send escalates when the course has no embedded knowledge yet', async () => {
      const student = await seedUser(Role.STUDENT);
      const { courseId } = await seedEnrolledCourse(student.id);
      const convRes = await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/conversation`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);
      const conversationId = (convRes.body as ConversationResponseBody).id;

      const socket = await connectSocket(INSTANCE_A_PORT, student.accessToken);
      try {
        socket.emit('conversation:join', { conversationId });
        const joined = await waitForEvent<{ conversationId: string }>(
          socket,
          'conversation:joined',
        );
        expect(joined.conversationId).toBe(conversationId);

        const escalationCreated = waitForEvent<{ escalationId: string }>(
          socket,
          'escalation:created',
        );
        socket.emit('message:send', {
          conversationId,
          content: 'How do closures work?',
        });
        const { escalationId } = await escalationCreated;
        expect(escalationId).toBeTruthy();

        const escalation = await prisma.escalation.findUniqueOrThrow({
          where: { id: escalationId },
        });
        expect(escalation.status).toBe(EscalationStatus.OPEN);

        const messagesRes = await request(app.getHttpServer())
          .get(`/api/v1/conversations/${conversationId}/messages`)
          .set('Authorization', `Bearer ${student.accessToken}`)
          .expect(200);
        const messages = messagesRes.body as ListMessagesResponseBody;
        expect(
          messages.data.some((m) => m.content === 'How do closures work?'),
        ).toBe(true);
      } finally {
        socket.disconnect();
      }
    }, 20_000);

    it('streams message:chunk + message:complete and does not escalate when ai finds relevant content and answers confidently', async () => {
      const student = await seedUser(Role.STUDENT);
      const { courseId } = await seedEnrolledCourse(student.id);
      await seedKnowledgeChunk(courseId);
      const convRes = await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/conversation`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);
      const conversationId = (convRes.body as ConversationResponseBody).id;

      const socket = await connectSocket(INSTANCE_A_PORT, student.accessToken);
      try {
        socket.emit('conversation:join', { conversationId });
        await waitForEvent(socket, 'conversation:joined');

        const chunkEvent = waitForEvent<{ messageId: string; delta: string }>(
          socket,
          'message:chunk',
        );
        const completeEvent = waitForEvent<{
          messageId: string;
          confidenceScore: number;
        }>(socket, 'message:complete');
        let escalationFired = false;
        socket.once('escalation:created', () => {
          escalationFired = true;
        });

        socket.emit('message:send', {
          conversationId,
          content: 'What is a closure?',
        });

        const chunk = await chunkEvent;
        expect(chunk.delta).toBe(
          'A closure captures variables from its enclosing scope.',
        );

        const complete = await completeEvent;
        expect(complete.messageId).toBe(chunk.messageId);
        expect(complete.confidenceScore).toBe(9);
        expect(escalationFired).toBe(false);

        const assistantMessage = await prisma.message.findUniqueOrThrow({
          where: { id: complete.messageId },
        });
        expect(assistantMessage.role).toBe('ASSISTANT');
        expect(assistantMessage.retrievedChunkIds.length).toBe(1);

        const escalationCount = await prisma.escalation.count({
          where: { messageId: complete.messageId },
        });
        expect(escalationCount).toBe(0);
      } finally {
        socket.disconnect();
      }
    }, 20_000);
  });

  describe('escalations REST', () => {
    it("blocks a non-owning instructor's answer, and lists escalations for the owning instructor", async () => {
      const student = await seedUser(Role.STUDENT);
      const { courseId, instructor } = await seedEnrolledCourse(student.id);
      const convRes = await request(app.getHttpServer())
        .get(`/api/v1/courses/${courseId}/conversation`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);
      const conversationId = (convRes.body as ConversationResponseBody).id;

      const socket = await connectSocket(INSTANCE_A_PORT, student.accessToken);
      let escalationId: string;
      try {
        socket.emit('conversation:join', { conversationId });
        await waitForEvent(socket, 'conversation:joined');
        const created = waitForEvent<{ escalationId: string }>(
          socket,
          'escalation:created',
        );
        socket.emit('message:send', { conversationId, content: 'Need help' });
        escalationId = (await created).escalationId;
      } finally {
        socket.disconnect();
      }

      const otherInstructor = await seedUser(Role.INSTRUCTOR);
      await request(app.getHttpServer())
        .post(`/api/v1/escalations/${escalationId}/answer`)
        .set('Authorization', `Bearer ${otherInstructor.accessToken}`)
        .send({ answer: 'Should fail' })
        .expect(403);

      const listRes = await request(app.getHttpServer())
        .get('/api/v1/instructors/me/escalations')
        .query({ status: EscalationStatus.OPEN })
        .set('Authorization', `Bearer ${instructor.accessToken}`)
        .expect(200);
      const list = listRes.body as ListEscalationsResponseBody;
      expect(list.data.some((e) => e.id === escalationId)).toBe(true);
    }, 20_000);
  });

  describe('exit criterion: cross-instance delivery via the Redis Socket.IO adapter', () => {
    it('delivers escalation:answered to a client connected to instance A when the instructor answers against instance B', async () => {
      const appB = await buildApp(INSTANCE_B_PORT);
      try {
        const student = await seedUser(Role.STUDENT);
        const { courseId, instructor } = await seedEnrolledCourse(student.id);
        const convRes = await request(app.getHttpServer())
          .get(`/api/v1/courses/${courseId}/conversation`)
          .set('Authorization', `Bearer ${student.accessToken}`)
          .expect(200);
        const conversationId = (convRes.body as ConversationResponseBody).id;

        // Student connects to instance A only, and stays connected there.
        const studentSocket = await connectSocket(
          INSTANCE_A_PORT,
          student.accessToken,
        );
        try {
          studentSocket.emit('conversation:join', { conversationId });
          await waitForEvent(studentSocket, 'conversation:joined');

          const created = waitForEvent<{ escalationId: string }>(
            studentSocket,
            'escalation:created',
          );
          studentSocket.emit('message:send', {
            conversationId,
            content: 'Can you explain generics?',
          });
          const { escalationId } = await created;

          const answeredOnStudentSocket = waitForEvent<{
            escalationId: string;
            instructorAnswer: string;
          }>(studentSocket, 'escalation:answered');

          // The instructor answers via a REST call against instance B —
          // a genuinely different Nest application/HTTP server than the one
          // the student's socket is connected to. Without the Redis
          // adapter relaying the room broadcast between instances, the
          // student's socket (on instance A) would never see this.
          await request(appB.getHttpServer())
            .post(`/api/v1/escalations/${escalationId}/answer`)
            .set('Authorization', `Bearer ${instructor.accessToken}`)
            .send({ answer: 'Generics let you parameterize types.' })
            .expect(201);

          const payload = await answeredOnStudentSocket;
          expect(payload.escalationId).toBe(escalationId);
          expect(payload.instructorAnswer).toBe(
            'Generics let you parameterize types.',
          );
        } finally {
          studentSocket.disconnect();
        }
      } finally {
        await appB.close();
      }
    }, 30_000);
  });
});
