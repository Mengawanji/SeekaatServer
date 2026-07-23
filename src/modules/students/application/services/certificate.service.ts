import { Inject, Injectable } from '@nestjs/common';
import {
  type ICertificateRepository,
  CERTIFICATE_REPOSITORY,
} from '../../domain/repositories/certificate.repository.interface';
import { CertificateNotFoundException } from '../../domain/exceptions/certificate-not-found.exception';
import { OffsetPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';
import { OffsetPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';
import { ListCertificatesResponseDto } from '../dto/list-certificates-response.dto';
import { CertificateVerificationResponseDto } from '../dto/certificate-verification-response.dto';
import {
  toCertificateResponseDto,
  toCertificateVerificationResponseDto,
} from '../mappers/certificate.mapper';

@Injectable()
export class CertificateService {
  constructor(
    @Inject(CERTIFICATE_REPOSITORY)
    private readonly certificateRepository: ICertificateRepository,
  ) {}

  async listMine(
    studentId: string,
    query: OffsetPaginationQueryDto,
  ): Promise<ListCertificatesResponseDto> {
    const { page, limit } = query;
    const { data, total } = await this.certificateRepository.listByStudent(
      studentId,
      page,
      limit,
    );

    return new ListCertificatesResponseDto(
      data.map(toCertificateResponseDto),
      new OffsetPaginationMetaDto(page, limit, total),
    );
  }

  async verify(code: string): Promise<CertificateVerificationResponseDto> {
    const verification =
      await this.certificateRepository.findByVerificationCode(code);
    if (!verification) {
      throw new CertificateNotFoundException();
    }
    return toCertificateVerificationResponseDto(verification);
  }
}
