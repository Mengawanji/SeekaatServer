import { ApiProperty } from '@nestjs/swagger';

/** Minimal 200 ack body Stripe expects for every webhook delivery it receives, acted on or not. */
export class WebhookAckResponseDto {
  @ApiProperty()
  received: boolean;

  constructor(received: boolean) {
    this.received = received;
  }
}
