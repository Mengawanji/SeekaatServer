import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { CursorPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';
import { NotificationService } from '../../application/services/notification.service';
import { ListNotificationsResponseDto } from '../../application/dto/list-notifications-response.dto';
import { NotificationResponseDto } from '../../application/dto/notification-response.dto';
import { MarkAllReadResponseDto } from '../../application/dto/mark-all-read-response.dto';

@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  @ApiOperation({ summary: "List the caller's notifications" })
  @ApiResponse({ status: 200, type: ListNotificationsResponseDto })
  list(
    @CurrentUser() user: JwtPayload,
    @Query() query: CursorPaginationQueryDto,
  ): Promise<ListNotificationsResponseDto> {
    return this.notificationService.listForUser(user.sub, query);
  }

  @Patch(':id/read')
  @ApiOperation({
    summary: 'Mark a single notification read (ownership-checked)',
  })
  @ApiResponse({ status: 200, type: NotificationResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller does not own this notification',
  })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  markRead(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<NotificationResponseDto> {
    return this.notificationService.markRead(id, user.sub);
  }

  @Patch('read-all')
  @ApiOperation({ summary: "Mark all of the caller's notifications read" })
  @ApiResponse({ status: 200, type: MarkAllReadResponseDto })
  async markAllRead(
    @CurrentUser() user: JwtPayload,
  ): Promise<MarkAllReadResponseDto> {
    const count = await this.notificationService.markAllRead(user.sub);
    return new MarkAllReadResponseDto(count);
  }
}
