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
import { NotificationType, Role } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/config/app-config.service';
import { HttpExceptionFilter } from '../src/filters/http-exception.filter';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { REDIS_CLIENT } from '../src/database/redis/redis.constants';
import { RedisIoAdapter } from '../src/websocket/redis-io.adapter';
import {
  IMailerService as IAuthMailerService,
  MAILER_SERVICE as AUTH_MAILER_SERVICE,
  SendMailInput as AuthSendMailInput,
} from '../src/modules/auth/infrastructure/external/mailer/mailer.interface';
import {
  IMailerService,
  MAILER_SERVICE,
  SendMailInput,
} from '../src/modules/notifications/infrastructure/external/mailer/mailer.interface';
import { EventPublisherService } from '../src/queues/producers/event-publisher.service';
import { EnrollmentCompletedEvent } from '../src/modules/students/domain/events/enrollment-completed.event';
import { EscalationCreatedEvent } from '../src/modules/chat/domain/events/escalation-created.event';
import { EscalationAnsweredEvent } from '../src/modules/chat/domain/events/escalation-answered.event';
import { EscalationExpiredEvent } from '../src/modules/chat/domain/events/escalation-expired.event';
import { InstructorApprovalDecidedEvent } from '../src/modules/instructors/domain/events/instructor-approval-decided.event';
import { CoursePublishDecidedEvent } from '../src/modules/courses/domain/events/course-publish-decided.event';
import { RefundDecidedEvent } from '../src/modules/payments/domain/events/refund-decided.event';

class NoopAuthMailerService implements IAuthMailerService {
  sendMail(_input: AuthSendMailInput): Promise<void> {
    return Promise.resolve();
  }
}

/** Records every send so tests can assert email delivery without a real SMTP server. */
class FakeMailerService implements IMailerService {
  sent: SendMailInput[] = [];

  sendMail(input: SendMailInput): Promise<void> {
    this.sent.push(input);
    return Promise.resolve();
  }
}

interface NotificationResponseBody {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  metadata: Record<string, unknown> | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

interface ListNotificationsResponseBody {
  data: NotificationResponseBody[];
  meta: { nextCursor: string | null };
}

const PORT = 3103;

describe('Notifications (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let eventPublisher: EventPublisherService;
  let mailer: FakeMailerService;

  beforeAll(async () => {
    mailer = new FakeMailerService();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AUTH_MAILER_SERVICE)
      .useValue(new NoopAuthMailerService())
      .overrideProvider(MAILER_SERVICE)
      .useValue(mailer)
      .compile();

    app = moduleFixture.createNestApplication<INestApplication<App>>();
    app.setGlobalPrefix('api/v1', {
      exclude: ['health/live', 'health/ready'],
    });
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

    const redisClient = app.get<Redis>(REDIS_CLIENT);
    const redisIoAdapter = new RedisIoAdapter(app, redisClient);
    redisIoAdapter.connectToRedis();
    app.useWebSocketAdapter(redisIoAdapter);

    await app.init();
    await app.listen(PORT);

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
    eventPublisher = app.get(EventPublisherService);
  }, 30_000);

  afterAll(async () => {
    await app.close();
  });

  async function seedUser(
    role: Role,
  ): Promise<{ id: string; email: string; accessToken: string }> {
    const email = `e2e-notifications-${role.toLowerCase()}-${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        firstName: 'Test',
        lastName: role,
        role,
        isEmailVerified: true,
        passwordHash: null,
      },
    });
    const accessToken = jwtService.sign({ sub: user.id, email, role });
    return { id: user.id, email, accessToken };
  }

  async function pollUntil<T>(
    check: () => Promise<T | null>,
    timeoutMs = 10_000,
  ): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const result = await check();
      if (result) {
        return result;
      }
      if (Date.now() > deadline) {
        throw new Error('Timed out waiting for condition');
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  function connectSocket(accessToken: string): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const socket = io(`http://localhost:${PORT}/notifications`, {
        auth: { token: accessToken },
        transports: ['websocket'],
        forceNew: true,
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

  describe('WebSocket /notifications namespace', () => {
    it('disconnects a connection with no auth token', async () => {
      await new Promise<void>((resolve, reject) => {
        const socket = io(`http://localhost:${PORT}/notifications`, {
          transports: ['websocket'],
          forceNew: true,
          reconnection: false,
        });
        socket.once('disconnect', () => resolve());
        socket.once('connect_error', () => resolve());
        setTimeout(() => reject(new Error('Expected disconnect')), 5_000);
      });
    });
  });

  describe('event consumers — exit criterion: every published event type has a matching, tested consumer', () => {
    it('EnrollmentCompletedEvent: dispatches CERTIFICATE_ISSUED in-app, over WebSocket, and by email — a redelivery is idempotent (no duplicate row or email)', async () => {
      const student = await seedUser(Role.STUDENT);
      const socket = await connectSocket(student.accessToken);
      const pushPromise = waitForEvent<NotificationResponseBody>(
        socket,
        'notification:new',
      );

      const event = new EnrollmentCompletedEvent(
        randomUUID(),
        student.id,
        randomUUID(),
        randomUUID(),
      );
      await eventPublisher.publish(event);

      const pushed = await pushPromise;
      expect(pushed.type).toBe(NotificationType.CERTIFICATE_ISSUED);

      const row = await pollUntil(() =>
        prisma.notification.findUnique({ where: { id: pushed.id } }),
      );
      expect(row.userId).toBe(student.id);
      expect(row.type).toBe(NotificationType.CERTIFICATE_ISSUED);

      await pollUntil(() =>
        Promise.resolve(
          mailer.sent.some((m) => m.to === student.email) ? true : null,
        ),
      );
      const emailCountAfterFirst = mailer.sent.filter(
        (m) => m.to === student.email,
      ).length;
      expect(emailCountAfterFirst).toBe(1);

      // Redeliver the identical event (RabbitMQ at-least-once semantics) —
      // idempotent on the deterministic notification id: no duplicate row,
      // no duplicate email/push.
      await eventPublisher.publish(event);
      await new Promise((resolve) => setTimeout(resolve, 1_000));

      const count = await prisma.notification.count({
        where: {
          userId: student.id,
          type: NotificationType.CERTIFICATE_ISSUED,
        },
      });
      expect(count).toBe(1);
      expect(mailer.sent.filter((m) => m.to === student.email).length).toBe(
        emailCountAfterFirst,
      );

      socket.disconnect();
    }, 20_000);

    it('EscalationCreatedEvent: notifies the instructor', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const event = new EscalationCreatedEvent(
        randomUUID(),
        randomUUID(),
        randomUUID(),
        instructor.id,
      );
      await eventPublisher.publish(event);

      const row = await pollUntil(() =>
        prisma.notification.findFirst({
          where: {
            userId: instructor.id,
            type: NotificationType.AI_ESCALATION_CREATED,
          },
        }),
      );
      expect(row.title).toContain('attention');
    });

    it('EscalationAnsweredEvent: notifies the student and quotes the instructor answer', async () => {
      const student = await seedUser(Role.STUDENT);
      const event = new EscalationAnsweredEvent(
        randomUUID(),
        randomUUID(),
        randomUUID(),
        student.id,
        'Because closures retain a reference to their lexical scope.',
        randomUUID(),
      );
      await eventPublisher.publish(event);

      const row = await pollUntil(() =>
        prisma.notification.findFirst({
          where: {
            userId: student.id,
            type: NotificationType.AI_ESCALATION_ANSWERED,
          },
        }),
      );
      expect(row.body).toContain('closures retain a reference');
    });

    it('EscalationExpiredEvent: notifies the student', async () => {
      const student = await seedUser(Role.STUDENT);
      const event = new EscalationExpiredEvent(
        randomUUID(),
        student.id,
        randomUUID(),
      );
      await eventPublisher.publish(event);

      await pollUntil(() =>
        prisma.notification.findFirst({
          where: {
            userId: student.id,
            type: NotificationType.AI_ESCALATION_EXPIRED,
          },
        }),
      );
    });

    it('InstructorApprovalDecidedEvent: notifies the applicant with the rejection reason', async () => {
      const applicant = await seedUser(Role.STUDENT);
      const event = new InstructorApprovalDecidedEvent(
        randomUUID(),
        applicant.id,
        'REJECTED',
        'Incomplete credentials',
      );
      await eventPublisher.publish(event);

      const row = await pollUntil(() =>
        prisma.notification.findFirst({
          where: {
            userId: applicant.id,
            type: NotificationType.INSTRUCTOR_APPROVAL_DECISION,
          },
        }),
      );
      expect(row.body).toContain('Incomplete credentials');
    });

    it('CoursePublishDecidedEvent: notifies the instructor on approval', async () => {
      const instructor = await seedUser(Role.INSTRUCTOR);
      const event = new CoursePublishDecidedEvent(
        randomUUID(),
        instructor.id,
        'APPROVED',
      );
      await eventPublisher.publish(event);

      const row = await pollUntil(() =>
        prisma.notification.findFirst({
          where: {
            userId: instructor.id,
            type: NotificationType.COURSE_PUBLISHED,
          },
        }),
      );
      expect(row.title).toContain('published');
    });

    it('RefundDecidedEvent: notifies the student on approval', async () => {
      const student = await seedUser(Role.STUDENT);
      const event = new RefundDecidedEvent(
        randomUUID(),
        randomUUID(),
        student.id,
        'APPROVED',
      );
      await eventPublisher.publish(event);

      const row = await pollUntil(() =>
        prisma.notification.findFirst({
          where: {
            userId: student.id,
            type: NotificationType.REFUND_PROCESSED,
          },
        }),
      );
      expect(row.title).toContain('approved');
    });
  });

  describe('GET /notifications [cursor]', () => {
    it("lists the caller's notifications, most recent first", async () => {
      const student = await seedUser(Role.STUDENT);
      await prisma.notification.create({
        data: {
          userId: student.id,
          type: NotificationType.CERTIFICATE_ISSUED,
          channel: 'IN_APP',
          title: 'Older',
          body: 'Older notification',
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 10));
      const newer = await prisma.notification.create({
        data: {
          userId: student.id,
          type: NotificationType.CERTIFICATE_ISSUED,
          channel: 'IN_APP',
          title: 'Newer',
          body: 'Newer notification',
        },
      });

      const res = await request(app.getHttpServer())
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);

      const body = res.body as ListNotificationsResponseBody;
      expect(body.data).toHaveLength(2);
      expect(body.data[0].id).toBe(newer.id);
    });

    it("does not leak another user's notifications", async () => {
      const student = await seedUser(Role.STUDENT);
      const other = await seedUser(Role.STUDENT);
      await prisma.notification.create({
        data: {
          userId: other.id,
          type: NotificationType.CERTIFICATE_ISSUED,
          channel: 'IN_APP',
          title: "Someone else's",
          body: 'Body',
        },
      });

      const res = await request(app.getHttpServer())
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);

      expect((res.body as ListNotificationsResponseBody).data).toHaveLength(0);
    });
  });

  describe('PATCH /notifications/:id/read', () => {
    it('marks an owned notification read', async () => {
      const student = await seedUser(Role.STUDENT);
      const notification = await prisma.notification.create({
        data: {
          userId: student.id,
          type: NotificationType.CERTIFICATE_ISSUED,
          channel: 'IN_APP',
          title: 'Title',
          body: 'Body',
        },
      });

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/notifications/${notification.id}/read`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);

      expect((res.body as NotificationResponseBody).isRead).toBe(true);
      expect((res.body as NotificationResponseBody).readAt).not.toBeNull();
    });

    it("returns 403 for another user's notification", async () => {
      const student = await seedUser(Role.STUDENT);
      const other = await seedUser(Role.STUDENT);
      const notification = await prisma.notification.create({
        data: {
          userId: other.id,
          type: NotificationType.CERTIFICATE_ISSUED,
          channel: 'IN_APP',
          title: 'Title',
          body: 'Body',
        },
      });

      await request(app.getHttpServer())
        .patch(`/api/v1/notifications/${notification.id}/read`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(403);
    });

    it('returns 404 for a non-existent notification', async () => {
      const student = await seedUser(Role.STUDENT);

      await request(app.getHttpServer())
        .patch(`/api/v1/notifications/${randomUUID()}/read`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(404);
    });
  });

  describe('PATCH /notifications/read-all', () => {
    it("marks all of the caller's unread notifications read and returns the count", async () => {
      const student = await seedUser(Role.STUDENT);
      await prisma.notification.createMany({
        data: [
          {
            userId: student.id,
            type: NotificationType.CERTIFICATE_ISSUED,
            channel: 'IN_APP',
            title: 'A',
            body: 'A',
          },
          {
            userId: student.id,
            type: NotificationType.CERTIFICATE_ISSUED,
            channel: 'IN_APP',
            title: 'B',
            body: 'B',
          },
        ],
      });

      const res = await request(app.getHttpServer())
        .patch('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);

      expect((res.body as { count: number }).count).toBe(2);

      const remainingUnread = await prisma.notification.count({
        where: { userId: student.id, isRead: false },
      });
      expect(remainingUnread).toBe(0);
    });
  });
});
