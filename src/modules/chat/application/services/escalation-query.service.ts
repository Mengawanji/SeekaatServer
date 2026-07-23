import { Inject, Injectable } from '@nestjs/common';
import {
  type IEscalationRepository,
  ESCALATION_REPOSITORY,
} from '../../domain/repositories/escalation.repository.interface';
import { ListEscalationsQueryDto } from '../dto/list-escalations-query.dto';
import { ListEscalationsResponseDto } from '../dto/list-escalations-response.dto';
import { toEscalationResponseDto } from '../mappers/escalation.mapper';
import { OffsetPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';

/** `GET /instructors/me/escalations` — read-heavy, kept separate from the write path (architecture.md §3). */
@Injectable()
export class EscalationQueryService {
  constructor(
    @Inject(ESCALATION_REPOSITORY)
    private readonly escalationRepository: IEscalationRepository,
  ) {}

  async listForInstructor(
    instructorId: string,
    query: ListEscalationsQueryDto,
  ): Promise<ListEscalationsResponseDto> {
    const { page, limit, status } = query;
    const { data, total } = await this.escalationRepository.findByInstructor(
      instructorId,
      { status },
      page,
      limit,
    );

    return new ListEscalationsResponseDto(
      data.map(toEscalationResponseDto),
      new OffsetPaginationMetaDto(page, limit, total),
    );
  }
}
