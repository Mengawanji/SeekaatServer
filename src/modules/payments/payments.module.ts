import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
import { PaymentsController } from './presentation/controllers/payments.controller';
import { WebhooksController } from './presentation/controllers/webhooks.controller';
import { RefundRequestsController } from './presentation/controllers/refund-requests.controller';
import { CheckoutService } from './application/services/checkout.service';
import { StripeWebhookService } from './application/services/stripe-webhook.service';
import { PurchaseService } from './application/services/purchase.service';
import { RefundRequestService } from './application/services/refund-request.service';
import { RefundModerationService } from './application/services/refund-moderation.service';
import { PURCHASE_REPOSITORY } from './domain/repositories/purchase.repository.interface';
import { PurchaseRepository } from './infrastructure/persistence/purchase.repository';
import { REFUND_REPOSITORY } from './domain/repositories/refund.repository.interface';
import { RefundRepository } from './infrastructure/persistence/refund.repository';
import { COURSE_LOOKUP_REPOSITORY } from './domain/repositories/course-lookup.repository.interface';
import { CourseLookupRepository } from './infrastructure/persistence/course-lookup.repository';
import { PAYMENT_GATEWAY } from './infrastructure/external/stripe/payment-gateway.interface';
import { StripePaymentGatewayService } from './infrastructure/external/stripe/stripe-payment-gateway.service';

@Module({
  imports: [QueuesModule],
  controllers: [
    PaymentsController,
    WebhooksController,
    RefundRequestsController,
  ],
  providers: [
    CheckoutService,
    StripeWebhookService,
    PurchaseService,
    RefundRequestService,
    RefundModerationService,
    { provide: PURCHASE_REPOSITORY, useClass: PurchaseRepository },
    { provide: REFUND_REPOSITORY, useClass: RefundRepository },
    { provide: COURSE_LOOKUP_REPOSITORY, useClass: CourseLookupRepository },
    { provide: PAYMENT_GATEWAY, useClass: StripePaymentGatewayService },
  ],
})
export class PaymentsModule {}
