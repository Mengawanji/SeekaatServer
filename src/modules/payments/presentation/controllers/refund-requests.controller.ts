import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../../../decorators/roles.decorator';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { CreateRefundRequestDto } from '../../application/dto/create-refund-request.dto';
import { RefundResponseDto } from '../../application/dto/refund-response.dto';
import { ListRefundRequestsQueryDto } from '../../application/dto/list-refund-requests-query.dto';
import { ListRefundRequestsResponseDto } from '../../application/dto/list-refund-requests-response.dto';
import { RefundRequestService } from '../../application/services/refund-request.service';
import { RefundModerationService } from '../../application/services/refund-moderation.service';

@ApiTags('payments')
@Controller('payments')
export class RefundRequestsController {
  constructor(
    private readonly refundRequestService: RefundRequestService,
    private readonly refundModerationService: RefundModerationService,
  ) {}

  @Post(':purchaseId/refund-request')
  @ApiOperation({
    summary: '422 if outside the 7-day refund window from Purchase.createdAt',
  })
  @ApiResponse({ status: 201, type: RefundResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller does not own this purchase',
  })
  @ApiResponse({ status: 404, description: 'Purchase not found' })
  @ApiResponse({
    status: 409,
    description: 'A refund was already requested for this purchase',
  })
  @ApiResponse({
    status: 422,
    description: 'Purchase not completed, or the refund window has expired',
  })
  createRefundRequest(
    @Param('purchaseId', ParseUUIDPipe) purchaseId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateRefundRequestDto,
  ): Promise<RefundResponseDto> {
    return this.refundRequestService.create(purchaseId, user.sub, dto);
  }

  @Get('refund-requests')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: 'Admin: list refund requests, filterable by status',
  })
  @ApiResponse({ status: 200, type: ListRefundRequestsResponseDto })
  @ApiResponse({ status: 403, description: 'Caller is not an admin' })
  listRefundRequests(
    @Query() query: ListRefundRequestsQueryDto,
  ): Promise<ListRefundRequestsResponseDto> {
    return this.refundModerationService.listRequests(query);
  }

  @Patch('refund-requests/:id/approve')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary:
      'Admin: approve a refund request, executes the real Stripe refund, writes AuditLog(REFUND_APPROVED), publishes RefundDecidedEvent',
  })
  @ApiResponse({ status: 200, type: RefundResponseDto })
  @ApiResponse({ status: 404, description: 'Refund request not found' })
  @ApiResponse({ status: 409, description: 'Refund request already reviewed' })
  approve(
    @Param('id', ParseUUIDPipe) refundId: string,
    @CurrentUser() admin: JwtPayload,
  ): Promise<RefundResponseDto> {
    return this.refundModerationService.approve(refundId, admin.sub);
  }

  @Patch('refund-requests/:id/reject')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary:
      'Admin: reject a refund request, writes AuditLog(REFUND_REJECTED), publishes RefundDecidedEvent',
  })
  @ApiResponse({ status: 200, type: RefundResponseDto })
  @ApiResponse({ status: 404, description: 'Refund request not found' })
  @ApiResponse({ status: 409, description: 'Refund request already reviewed' })
  reject(
    @Param('id', ParseUUIDPipe) refundId: string,
    @CurrentUser() admin: JwtPayload,
  ): Promise<RefundResponseDto> {
    return this.refundModerationService.reject(refundId, admin.sub);
  }
}
