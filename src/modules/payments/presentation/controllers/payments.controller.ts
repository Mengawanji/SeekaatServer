import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { OffsetPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';
import { CreateCheckoutSessionDto } from '../../application/dto/create-checkout-session.dto';
import { CheckoutSessionResponseDto } from '../../application/dto/checkout-session-response.dto';
import { ListPurchasesResponseDto } from '../../application/dto/list-purchases-response.dto';
import { CheckoutService } from '../../application/services/checkout.service';
import { PurchaseService } from '../../application/services/purchase.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly checkoutService: CheckoutService,
    private readonly purchaseService: PurchaseService,
  ) {}

  @Post('checkout-session')
  @ApiOperation({
    summary: 'Create a Stripe Checkout Session for a course purchase',
  })
  @ApiResponse({ status: 201, type: CheckoutSessionResponseDto })
  @ApiResponse({ status: 404, description: 'Course not found' })
  @ApiResponse({ status: 409, description: 'Caller already owns this course' })
  createCheckoutSession(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateCheckoutSessionDto,
  ): Promise<CheckoutSessionResponseDto> {
    return this.checkoutService.createCheckoutSession(
      user.sub,
      user.email,
      dto,
    );
  }

  @Get('me/purchases')
  @ApiOperation({ summary: "List the current student's purchase history" })
  @ApiResponse({ status: 200, type: ListPurchasesResponseDto })
  listMyPurchases(
    @CurrentUser() user: JwtPayload,
    @Query() query: OffsetPaginationQueryDto,
  ): Promise<ListPurchasesResponseDto> {
    return this.purchaseService.listMine(user.sub, query);
  }
}
