import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { ListMessagesQueryDto } from '../../application/dto/list-messages-query.dto';
import { ListMessagesResponseDto } from '../../application/dto/list-messages-response.dto';
import { ConversationResponseDto } from '../../application/dto/conversation-response.dto';
import { ConversationService } from '../../application/services/conversation.service';
import { GetConversationHistoryQuery } from '../../application/queries/get-conversation-history/get-conversation-history.query';

@ApiTags('chat')
@Controller()
export class ConversationsController {
  constructor(
    private readonly conversationService: ConversationService,
    private readonly queryBus: QueryBus,
  ) {}

  @Get('courses/:id/conversation')
  @ApiOperation({
    summary: "Gets-or-creates the caller's persistent chat thread for a course",
  })
  @ApiResponse({ status: 200, type: ConversationResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller is not enrolled in this course',
  })
  @ApiResponse({ status: 404, description: 'Course not found' })
  getOrCreate(
    @Param('id', ParseUUIDPipe) courseId: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<ConversationResponseDto> {
    return this.conversationService.getOrCreate(user.sub, courseId);
  }

  @Get('conversations/:id/messages')
  @ApiOperation({
    summary:
      "List a conversation's messages (ownership-checked: the student, the course's instructor, or an admin)",
  })
  @ApiResponse({ status: 200, type: ListMessagesResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller may not view this conversation',
  })
  @ApiResponse({ status: 404, description: 'Conversation not found' })
  getMessages(
    @Param('id', ParseUUIDPipe) conversationId: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: ListMessagesQueryDto,
  ): Promise<ListMessagesResponseDto> {
    return this.queryBus.execute(
      new GetConversationHistoryQuery(
        conversationId,
        user.sub,
        user.role,
        query.cursor,
        query.limit,
      ),
    );
  }
}
