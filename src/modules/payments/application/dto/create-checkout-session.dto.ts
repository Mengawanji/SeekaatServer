import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

/** `POST /payments/checkout-session` body (api-spec.md). */
export class CreateCheckoutSessionDto {
  @ApiProperty()
  @IsUUID()
  courseId: string;
}
