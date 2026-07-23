import { ApiProperty } from '@nestjs/swagger';

export class CheckoutSessionResponseDto {
  @ApiProperty()
  purchaseId: string;

  @ApiProperty()
  checkoutSessionId: string;

  @ApiProperty({
    description: 'Stripe-hosted checkout page the client should redirect to',
  })
  checkoutUrl: string;

  constructor(
    purchaseId: string,
    checkoutSessionId: string,
    checkoutUrl: string,
  ) {
    this.purchaseId = purchaseId;
    this.checkoutSessionId = checkoutSessionId;
    this.checkoutUrl = checkoutUrl;
  }
}
