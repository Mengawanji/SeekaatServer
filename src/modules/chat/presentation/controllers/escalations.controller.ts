import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CommandBus } from '@nestjs/cqrs';
import { Role } from '@prisma/client';
import { Roles } from '../../../../decorators/roles.decorator';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { ListEscalationsQueryDto } from '../../application/dto/list-escalations-query.dto';
import { ListEscalationsResponseDto } from '../../application/dto/list-escalations-response.dto';
import { AnswerEscalationDto } from '../../application/dto/answer-escalation.dto';
import { EscalationResponseDto } from '../../application/dto/escalation-response.dto';
import { EscalationQueryService } from '../../application/services/escalation-query.service';
import { AnswerEscalationCommand } from '../../application/commands/answer-escalation/answer-escalation.command';
import { toEscalationResponseDto } from '../../application/mappers/escalation.mapper';

@ApiTags('chat')
@Controller()
export class EscalationsController {
  constructor(
    private readonly escalationQueryService: EscalationQueryService,
    private readonly commandBus: CommandBus,
  ) {}

  @Get('instructors/me/escalations')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({
    summary: "List the current instructor's escalations, filterable by status",
  })
  @ApiResponse({ status: 200, type: ListEscalationsResponseDto })
  @ApiResponse({ status: 403, description: 'Caller is not an instructor' })
  list(
    @CurrentUser() user: JwtPayload,
    @Query() query: ListEscalationsQueryDto,
  ): Promise<ListEscalationsResponseDto> {
    return this.escalationQueryService.listForInstructor(user.sub, query);
  }

  @Post('escalations/:id/answer')
  @Roles(Role.INSTRUCTOR)
  @ApiOperation({
    summary:
      'Answer an escalation: sets status=ANSWERED, records the answer as a Message, publishes EscalationAnsweredEvent',
  })
  @ApiResponse({ status: 201, type: EscalationResponseDto })
  @ApiResponse({
    status: 403,
    description: 'Caller does not own this escalation',
  })
  @ApiResponse({ status: 404, description: 'Escalation not found' })
  @ApiResponse({ status: 409, description: 'Escalation is no longer open' })
  async answer(
    @Param('id', ParseUUIDPipe) escalationId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: AnswerEscalationDto,
  ): Promise<EscalationResponseDto> {
    const escalation = await this.commandBus.execute(
      new AnswerEscalationCommand(escalationId, user.sub, dto.answer),
    );
    return toEscalationResponseDto(escalation);
  }
}
