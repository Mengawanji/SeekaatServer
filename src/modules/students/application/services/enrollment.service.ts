import { Inject, Injectable } from '@nestjs/common';
import {
  type IEnrollmentRepository,
  ENROLLMENT_REPOSITORY,
} from '../../domain/repositories/enrollment.repository.interface';
import { OffsetPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';
import { OffsetPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';
import { ListEnrollmentsResponseDto } from '../dto/list-enrollments-response.dto';
import { toEnrollmentResponseDto } from '../mappers/enrollment.mapper';

@Injectable()
export class EnrollmentService {
  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: IEnrollmentRepository,
  ) {}

  async listMine(
    studentId: string,
    query: OffsetPaginationQueryDto,
  ): Promise<ListEnrollmentsResponseDto> {
    const { page, limit } = query;
    const { data, total } = await this.enrollmentRepository.listByStudent(
      studentId,
      page,
      limit,
    );

    return new ListEnrollmentsResponseDto(
      data.map(toEnrollmentResponseDto),
      new OffsetPaginationMetaDto(page, limit, total),
    );
  }
}
