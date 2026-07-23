import { Controller, Delete, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../../../decorators/roles.decorator';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { MessageResponseDto } from '../../application/dto/message-response.dto';
import { ReviewService } from '../../application/services/review.service';

@ApiTags('reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewService: ReviewService) {}

  @Delete(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: 'Admin: soft-delete a review, writes AuditLog(REVIEW_REMOVED)',
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({ status: 404, description: 'Review not found' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() admin: JwtPayload,
  ): Promise<MessageResponseDto> {
    return this.reviewService.remove(id, admin.sub);
  }
}
