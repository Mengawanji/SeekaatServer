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
import { PurchaseStatus, RefundStatus, Role } from '@prisma/client';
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
  CheckoutSession,
  CreateCheckoutSessionInput,
  IPaymentGateway,
  RefundResult,
  WebhookEvent,
} from '../src/modules/payments/infrastructure/external/stripe/payment-gateway.interface';
import { PAYMENT_GATEWAY } from '../src/modules/payments/infrastructure/external/stripe/payment-gateway.interface';
import { InvalidWebhookSignatureException } from '../src/modules/payments/domain/exceptions/invalid-webhook-signature.exception';

class NoopMailerService implements IMailerService {
  sendMail(_input: SendMailInput): Promise<void> {
    return Promise.resolve();
  }
}

const VALID_TEST_SIGNATURE = 'valid-test-signature';

/**
 * Stands in for the real Stripe SDK (module-checklist.md: external clients
 * "mockable via interface"). `parseWebhookEvent` treats the raw request body
 * as an already-serialized `WebhookEvent` JSON payload and rejects anything
 * not carrying `VALID_TEST_SIGNATURE`, so the e2e suite can exercise the real
 * HTTP → raw-body → signature-check → repository → RabbitMQ pipeline without
 * needing genuine Stripe HMAC signing.
 */
class FakePaymentGateway implements IPaymentGateway {
  createRefundCalls: string[] = [];

  createCheckoutSession(
    input: CreateCheckoutSessionInput,
  ): Promise<CheckoutSession> {
    return Promise.resolve({
      id: `cs_fake_${input.purchaseId}`,
      url: `https://fake-checkout.example/${input.purchaseId}`,
    });
  }

  createRefund(paymentIntentId: string): Promise<RefundResult> {
    this.createRefundCalls.push(paymentIntentId);
    return Promise.resolve({
      id: `re_fake_${paymentIntentId}`,
      status: 'succeeded',
    });
  }

  parseWebhookEvent(rawBody: Buffer, signature: string): WebhookEvent {
    if (signature !== VALID_TEST_SIGNATURE) {
      throw new InvalidWebhookSignatureException();
    }
    return JSON.parse(rawBody.toString()) as WebhookEvent;
  }
}

interface CheckoutSessionResponseBody {
  purchaseId: string;
  checkoutSessionId: string;
  checkoutUrl: string;
}

interface PurchaseResponseBody {
  id: string;
  courseId: string;
  status: PurchaseStatus;
}

interface ListPurchasesResponseBody {
  data: PurchaseResponseBody[];
  meta: { total: number };
}

interface RefundResponseBody {
  id: string;
  purchaseId: string;
  status: RefundStatus;
}

interface ListRefundRequestsResponseBody {
  data: RefundResponseBody[];
  meta: { total: number };
}

describe('Payments (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let paymentGateway: FakePaymentGateway;

  beforeAll(async () => {
    paymentGateway = new FakePaymentGateway();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MAILER_SERVICE)
      .useValue(new NoopMailerService())
      .overrideProvider(PAYMENT_GATEWAY)
      .useValue(paymentGateway)
      .compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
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
  ): Promise<{ id: string; email: string; accessToken: string }> {
    const email = `e2e-payments-${role.toLowerCase()}-${randomUUID()}@example.com`;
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

  async function seedPublishedCourse(priceCents = 5000): Promise<string> {
    const instructor = await seedUser(Role.INSTRUCTOR);
    const category = await prisma.category.create({
      data: {
        name: `E2E Payments Category ${randomUUID()}`,
        slug: `e2e-payments-category-${randomUUID()}`,
      },
    });
    const course = await prisma.course.create({
      data: {
        title: `E2E Payments Course ${randomUUID()}`,
        slug: `e2e-payments-course-${randomUUID()}`,
        description: 'x',
        priceCents,
        categoryId: category.id,
        instructorId: instructor.id,
        status: 'PUBLISHED',
      },
    });
    return course.id;
  }

  // A `string`, not a `Buffer` — superagent's `.send()` re-serializes any
  // non-string payload via `JSON.stringify` once `Content-Type:
  // application/json` is set (even a Buffer, producing a double-encoded
  // `{"type":"Buffer","data":[...]}` body), while a string is sent verbatim.
  // The server still receives real raw bytes either way — Express's rawBody
  // capture always produces a `Buffer` from the wire regardless of what the
  // client wrote.
  function webhookBody(event: WebhookEvent): string {
    return JSON.stringify(event);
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

  describe('POST /payments/checkout-session', () => {
    it('returns 404 for a non-existent/non-published course', async () => {
      const student = await seedUser(Role.STUDENT);
      await request(app.getHttpServer())
        .post('/api/v1/payments/checkout-session')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ courseId: randomUUID() })
        .expect(404);
    });

    it('creates a pending Purchase and returns a Stripe checkout URL', async () => {
      const student = await seedUser(Role.STUDENT);
      const courseId = await seedPublishedCourse(5000);

      const res = await request(app.getHttpServer())
        .post('/api/v1/payments/checkout-session')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ courseId })
        .expect(201);

      const body = res.body as CheckoutSessionResponseBody;
      expect(body.checkoutUrl).toContain(body.purchaseId);

      const purchase = await prisma.purchase.findUniqueOrThrow({
        where: { id: body.purchaseId },
      });
      expect(purchase.status).toBe(PurchaseStatus.PENDING);
      expect(purchase.stripeCheckoutSessionId).toBe(body.checkoutSessionId);
    });

    it('blocks starting a second checkout for a course already owned (COMPLETED purchase exists)', async () => {
      const student = await seedUser(Role.STUDENT);
      const courseId = await seedPublishedCourse(5000);
      const purchase = await prisma.purchase.create({
        data: {
          studentId: student.id,
          courseId,
          amountCents: 5000,
          status: PurchaseStatus.COMPLETED,
        },
      });

      await request(app.getHttpServer())
        .post('/api/v1/payments/checkout-session')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ courseId })
        .expect(409);

      // sanity: the seeded purchase itself is untouched
      const stored = await prisma.purchase.findUniqueOrThrow({
        where: { id: purchase.id },
      });
      expect(stored.status).toBe(PurchaseStatus.COMPLETED);
    });
  });

  describe('POST /payments/webhooks/stripe (🌐, no JWT) — exit criterion: idempotent on stripePaymentIntentId', () => {
    it('rejects a request with an invalid signature', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/payments/webhooks/stripe')
        .set('stripe-signature', 'not-the-right-signature')
        .send({ type: 'checkout.session.completed' })
        .expect(400);
    });

    it('acks unhandled event types without side effects', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/payments/webhooks/stripe')
        .set('stripe-signature', VALID_TEST_SIGNATURE)
        .set('Content-Type', 'application/json')
        .send(webhookBody({ type: 'payment_intent.created' }))
        .expect(200);
    });

    it('completes the Purchase, creates the Enrollment via PurchaseCompletedEvent, and a replay is a no-op', async () => {
      const student = await seedUser(Role.STUDENT);
      const courseId = await seedPublishedCourse(5000);

      const checkoutRes = await request(app.getHttpServer())
        .post('/api/v1/payments/checkout-session')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ courseId })
        .expect(201);
      const { purchaseId, checkoutSessionId } =
        checkoutRes.body as CheckoutSessionResponseBody;

      const paymentIntentId = `pi_fake_${purchaseId}`;
      const event: WebhookEvent = {
        type: 'checkout.session.completed',
        checkoutSessionCompleted: {
          purchaseId,
          checkoutSessionId,
          paymentIntentId,
        },
      };

      await request(app.getHttpServer())
        .post('/api/v1/payments/webhooks/stripe')
        .set('stripe-signature', VALID_TEST_SIGNATURE)
        .set('Content-Type', 'application/json')
        .send(webhookBody(event))
        .expect(200);

      const completed = await pollUntil(async () => {
        const purchase = await prisma.purchase.findUniqueOrThrow({
          where: { id: purchaseId },
        });
        return purchase.status === PurchaseStatus.COMPLETED ? purchase : null;
      });
      expect(completed.stripePaymentIntentId).toBe(paymentIntentId);

      // Cross-module: `students`' PurchaseCompletedConsumer creates the Enrollment.
      const enrollment = await pollUntil(() =>
        prisma.enrollment.findUnique({
          where: { studentId_courseId: { studentId: student.id, courseId } },
        }),
      );
      expect(enrollment.purchaseId).toBe(purchaseId);

      // Replay the identical payload — idempotent, no duplicate rows.
      await request(app.getHttpServer())
        .post('/api/v1/payments/webhooks/stripe')
        .set('stripe-signature', VALID_TEST_SIGNATURE)
        .set('Content-Type', 'application/json')
        .send(webhookBody(event))
        .expect(200);

      await new Promise((resolve) => setTimeout(resolve, 500));

      const purchaseCount = await prisma.purchase.count({
        where: { studentId: student.id, courseId },
      });
      expect(purchaseCount).toBe(1);
      const enrollmentCount = await prisma.enrollment.count({
        where: { studentId: student.id, courseId },
      });
      expect(enrollmentCount).toBe(1);
    }, 20_000);
  });

  describe('GET /payments/me/purchases [offset]', () => {
    it("lists the caller's purchases", async () => {
      const student = await seedUser(Role.STUDENT);
      const courseId = await seedPublishedCourse(5000);
      await prisma.purchase.create({
        data: {
          studentId: student.id,
          courseId,
          amountCents: 5000,
          status: PurchaseStatus.COMPLETED,
        },
      });

      const res = await request(app.getHttpServer())
        .get('/api/v1/payments/me/purchases')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(200);

      const body = res.body as ListPurchasesResponseBody;
      expect(body.data).toHaveLength(1);
      expect(body.meta.total).toBe(1);
    });
  });

  describe('POST /payments/:purchaseId/refund-request — exit criterion: 422 outside window before any Stripe call', () => {
    it('returns 422 and makes no Stripe call for a purchase completed 8 days ago', async () => {
      const student = await seedUser(Role.STUDENT);
      const courseId = await seedPublishedCourse(5000);
      const purchase = await prisma.purchase.create({
        data: {
          studentId: student.id,
          courseId,
          amountCents: 5000,
          status: PurchaseStatus.COMPLETED,
          createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        },
      });
      const callsBefore = paymentGateway.createRefundCalls.length;

      await request(app.getHttpServer())
        .post(`/api/v1/payments/${purchase.id}/refund-request`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ reason: 'too late' })
        .expect(422);

      expect(paymentGateway.createRefundCalls.length).toBe(callsBefore);
    });

    it('blocks a non-owning student', async () => {
      const student = await seedUser(Role.STUDENT);
      const other = await seedUser(Role.STUDENT);
      const courseId = await seedPublishedCourse(5000);
      const purchase = await prisma.purchase.create({
        data: {
          studentId: student.id,
          courseId,
          amountCents: 5000,
          status: PurchaseStatus.COMPLETED,
        },
      });

      await request(app.getHttpServer())
        .post(`/api/v1/payments/${purchase.id}/refund-request`)
        .set('Authorization', `Bearer ${other.accessToken}`)
        .send({})
        .expect(403);
    });

    it('creates a refund request within the window, and blocks a duplicate request', async () => {
      const student = await seedUser(Role.STUDENT);
      const courseId = await seedPublishedCourse(5000);
      const purchase = await prisma.purchase.create({
        data: {
          studentId: student.id,
          courseId,
          amountCents: 5000,
          status: PurchaseStatus.COMPLETED,
        },
      });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/payments/${purchase.id}/refund-request`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ reason: 'changed my mind' })
        .expect(201);
      expect((res.body as RefundResponseBody).status).toBe(
        RefundStatus.REQUESTED,
      );

      await request(app.getHttpServer())
        .post(`/api/v1/payments/${purchase.id}/refund-request`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ reason: 'again' })
        .expect(409);
    });
  });

  describe('admin refund moderation', () => {
    async function seedCompletedPurchaseWithRefund(): Promise<{
      studentAccessToken: string;
      purchaseId: string;
      refundId: string;
    }> {
      const student = await seedUser(Role.STUDENT);
      const courseId = await seedPublishedCourse(5000);
      const purchase = await prisma.purchase.create({
        data: {
          studentId: student.id,
          courseId,
          amountCents: 5000,
          status: PurchaseStatus.COMPLETED,
          stripePaymentIntentId: `pi_fake_${randomUUID()}`,
        },
      });
      const refundRes = await request(app.getHttpServer())
        .post(`/api/v1/payments/${purchase.id}/refund-request`)
        .set('Authorization', `Bearer ${student.accessToken}`)
        .send({ reason: 'refund me' })
        .expect(201);

      return {
        studentAccessToken: student.accessToken,
        purchaseId: purchase.id,
        refundId: (refundRes.body as RefundResponseBody).id,
      };
    }

    it('blocks a non-admin from listing refund requests', async () => {
      const student = await seedUser(Role.STUDENT);
      await request(app.getHttpServer())
        .get('/api/v1/payments/refund-requests')
        .set('Authorization', `Bearer ${student.accessToken}`)
        .expect(403);
    });

    it('approve executes the real Stripe refund and marks the Purchase REFUNDED', async () => {
      const { purchaseId, refundId } = await seedCompletedPurchaseWithRefund();
      const admin = await seedUser(Role.ADMIN);
      const callsBefore = paymentGateway.createRefundCalls.length;

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/payments/refund-requests/${refundId}/approve`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);

      expect((res.body as RefundResponseBody).status).toBe(
        RefundStatus.PROCESSED,
      );
      expect(paymentGateway.createRefundCalls.length).toBe(callsBefore + 1);

      const purchase = await prisma.purchase.findUniqueOrThrow({
        where: { id: purchaseId },
      });
      expect(purchase.status).toBe(PurchaseStatus.REFUNDED);

      const auditLog = await prisma.auditLog.findFirst({
        where: { action: 'REFUND_APPROVED', targetId: refundId },
      });
      expect(auditLog).not.toBeNull();

      // Already-decided — cannot be approved/rejected again.
      await request(app.getHttpServer())
        .patch(`/api/v1/payments/refund-requests/${refundId}/approve`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(409);
    });

    it('reject does not call Stripe and marks the refund REJECTED', async () => {
      const { refundId } = await seedCompletedPurchaseWithRefund();
      const admin = await seedUser(Role.ADMIN);
      const callsBefore = paymentGateway.createRefundCalls.length;

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/payments/refund-requests/${refundId}/reject`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);

      expect((res.body as RefundResponseBody).status).toBe(
        RefundStatus.REJECTED,
      );
      expect(paymentGateway.createRefundCalls.length).toBe(callsBefore);

      const auditLog = await prisma.auditLog.findFirst({
        where: { action: 'REFUND_REJECTED', targetId: refundId },
      });
      expect(auditLog).not.toBeNull();
    });

    it('lists refund requests filtered by status', async () => {
      await seedCompletedPurchaseWithRefund();
      const admin = await seedUser(Role.ADMIN);

      const res = await request(app.getHttpServer())
        .get('/api/v1/payments/refund-requests')
        .query({ status: RefundStatus.REQUESTED })
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);

      const body = res.body as ListRefundRequestsResponseBody;
      expect(body.data.length).toBeGreaterThanOrEqual(1);
      expect(body.data.every((r) => r.status === RefundStatus.REQUESTED)).toBe(
        true,
      );
    });
  });
});
