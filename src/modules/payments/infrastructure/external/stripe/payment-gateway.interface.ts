export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface CreateCheckoutSessionInput {
  purchaseId: string;
  courseTitle: string;
  amountCents: number;
  currency: string;
  customerEmail: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSession {
  id: string;
  url: string;
}

export interface RefundResult {
  id: string;
  /** Stripe's own `Refund.status`: `'pending' | 'succeeded' | 'failed' | 'canceled'`. */
  status: string;
}

export interface CheckoutSessionCompletedPayload {
  purchaseId: string;
  checkoutSessionId: string;
  paymentIntentId: string;
}

/**
 * Deliberately narrow — only the one event shape `StripeWebhookService`
 * currently acts on is surfaced here. Every other Stripe event type Stripe
 * may deliver (Stripe expects a 200 for all of them, acted on or not) comes
 * through with `checkoutSessionCompleted` left `undefined`.
 */
export interface WebhookEvent {
  type: string;
  checkoutSessionCompleted?: CheckoutSessionCompletedPayload;
}

/**
 * Isolates the Stripe SDK behind an interface (module-checklist.md:
 * "External clients ... isolated in infrastructure/external, mockable via
 * interface") — no `Stripe.*` SDK type ever appears outside
 * `infrastructure/external/stripe/`.
 */
export interface IPaymentGateway {
  createCheckoutSession(
    input: CreateCheckoutSessionInput,
  ): Promise<CheckoutSession>;

  createRefund(paymentIntentId: string): Promise<RefundResult>;

  /**
   * Verifies `signature` against `rawBody` using the raw bytes Stripe signed
   * (architecture.md's Stripe webhook idempotency note) and parses the
   * event. Throws `InvalidWebhookSignatureException` on verification
   * failure.
   */
  parseWebhookEvent(rawBody: Buffer, signature: string): WebhookEvent;
}
