import { Inject, Injectable } from '@nestjs/common';
import {
  type IPurchaseRepository,
  PURCHASE_REPOSITORY,
} from '../../domain/repositories/purchase.repository.interface';
import { OffsetPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';
import { OffsetPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';
import { ListPurchasesResponseDto } from '../dto/list-purchases-response.dto';
import { toPurchaseResponseDto } from '../mappers/purchase.mapper';

@Injectable()
export class PurchaseService {
  constructor(
    @Inject(PURCHASE_REPOSITORY)
    private readonly purchaseRepository: IPurchaseRepository,
  ) {}

  async listMine(
    studentId: string,
    query: OffsetPaginationQueryDto,
  ): Promise<ListPurchasesResponseDto> {
    const { page, limit } = query;
    const { data, total } = await this.purchaseRepository.listByStudent(
      studentId,
      page,
      limit,
    );

    return new ListPurchasesResponseDto(
      data.map(toPurchaseResponseDto),
      new OffsetPaginationMetaDto(page, limit, total),
    );
  }
}
