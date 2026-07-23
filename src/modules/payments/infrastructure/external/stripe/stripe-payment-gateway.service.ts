import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { AppConfigService } from '../../../../../config/app-config.service';
import { InvalidWebhookSignatureException } from '../../../domain/exceptions/invalid-webhook-signature.exception';
import {
  CheckoutSession,
  CreateCheckoutSessionInput,
  IPaymentGateway,
  RefundResult,
  WebhookEvent,
} from './payment-gateway.interface';

@Injectable()
export class StripePaymentGatewayService implements IPaymentGateway {
  private readonly stripe: Stripe;
  private readonly webhookSecret: string;

  constructor(appConfig: AppConfigService) {
    const { secretKey, webhookSecret } = appConfig.stripe;
    this.stripe = new Stripe(secretKey);
    this.webhookSecret = webhookSecret;
  }

  async createCheckoutSession(
    input: CreateCheckoutSessionInput,
  ): Promise<CheckoutSession> {
    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: input.customerEmail,
      line_items: [
        {
          price_data: {
            currency: input.currency,
            unit_amount: input.amountCents,
            product_data: { name: input.courseTitle },
          },
          quantity: 1,
        },
      ],
      // Read back by the webhook handler to resolve the Purchase row
      // (payment-gateway.interface.ts's WebhookEvent.checkoutSessionCompleted).
      metadata: { purchaseId: input.purchaseId },
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
    });

    if (!session.url) {
      throw new Error('Stripe did not return a checkout session URL');
    }
    return { id: session.id, url: session.url };
  }

  async createRefund(paymentIntentId: string): Promise<RefundResult> {
    const refund = await this.stripe.refunds.create({
      payment_intent: paymentIntentId,
    });
    return { id: refund.id, status: refund.status ?? 'pending' };
  }

  parseWebhookEvent(rawBody: Buffer, signature: string): WebhookEvent {
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        this.webhookSecret,
      );
    } catch {
      throw new InvalidWebhookSignatureException();
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const purchaseId = session.metadata?.purchaseId;
      const paymentIntentId =
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : session.payment_intent?.id;

      if (purchaseId && paymentIntentId) {
        return {
          type: event.type,
          checkoutSessionCompleted: {
            purchaseId,
            checkoutSessionId: session.id,
            paymentIntentId,
          },
        };
      }
    }

    return { type: event.type };
  }
}
