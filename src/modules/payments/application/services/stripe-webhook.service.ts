import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type IPurchaseRepository,
  PURCHASE_REPOSITORY,
} from '../../domain/repositories/purchase.repository.interface';
import {
  type IPaymentGateway,
  PAYMENT_GATEWAY,
} from '../../infrastructure/external/stripe/payment-gateway.interface';
import { PurchaseCompletedEvent } from '../../domain/events/purchase-completed.event';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';

/**
 * `POST /payments/webhooks/stripe` (🌐, Stripe-signature verified, not JWT).
 * Idempotent on `stripePaymentIntentId` (implementation-plan.md's Phase 8
 * exit criterion) — delegated to `IPurchaseRepository.markCompleted`, which
 * treats a replayed `checkout.session.completed` payload for an
 * already-COMPLETED purchase as a no-op rather than an error or a duplicate
 * write.
 */
@Injectable()
export class StripeWebhookService {
  private readonly logger = new Logger(StripeWebhookService.name);

  constructor(
    @Inject(PURCHASE_REPOSITORY)
    private readonly purchaseRepository: IPurchaseRepository,
    @Inject(PAYMENT_GATEWAY)
    private readonly paymentGateway: IPaymentGateway,
    private readonly eventPublisher: EventPublisherService,
  ) {}

  async handleWebhook(rawBody: Buffer, signature: string): Promise<void> {
    const event = this.paymentGateway.parseWebhookEvent(rawBody, signature);

    if (!event.checkoutSessionCompleted) {
      // Stripe delivers many event types; we only act on this one, but every
      // delivery still gets a 200 ack from the controller regardless.
      this.logger.debug(
        `Ignoring unhandled Stripe webhook event: ${event.type}`,
      );
      return;
    }

    const { purchaseId, paymentIntentId } = event.checkoutSessionCompleted;
    const { purchase, justCompleted } =
      await this.purchaseRepository.markCompleted(purchaseId, paymentIntentId);

    if (!justCompleted) {
      this.logger.debug(
        `Purchase ${purchaseId} already completed — replay ignored`,
      );
      return;
    }

    this.logger.log(`Purchase ${purchase.id} completed`);
    await this.eventPublisher.publish(
      new PurchaseCompletedEvent(
        purchase.id,
        purchase.studentId,
        purchase.courseId,
      ),
    );
  }
}
