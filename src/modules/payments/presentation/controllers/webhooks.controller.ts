import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../../../../decorators/public.decorator';
import { InvalidWebhookSignatureException } from '../../domain/exceptions/invalid-webhook-signature.exception';
import { WebhookAckResponseDto } from '../../application/dto/webhook-ack-response.dto';
import { StripeWebhookService } from '../../application/services/stripe-webhook.service';

@ApiTags('payments')
@Controller('payments/webhooks')
export class WebhooksController {
  constructor(private readonly stripeWebhookService: StripeWebhookService) {}

  @Public()
  @Post('stripe')
  @ApiOperation({
    summary:
      'Stripe webhook receiver — signature-verified via the stripe-signature header, not JWT',
  })
  @ApiResponse({ status: 200, type: WebhookAckResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid Stripe webhook signature' })
  @HttpCode(HttpStatus.OK)
  async handleStripeWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ): Promise<WebhookAckResponseDto> {
    // `req.rawBody` is populated by `NestFactory.create(AppModule, { rawBody:
    // true })` (main.ts) — signature verification must run against the exact
    // bytes Stripe signed, not a re-serialized `req.body`.
    if (!req.rawBody) {
      throw new InvalidWebhookSignatureException();
    }
    await this.stripeWebhookService.handleWebhook(req.rawBody, signature);
    return new WebhookAckResponseDto(true);
  }
}
