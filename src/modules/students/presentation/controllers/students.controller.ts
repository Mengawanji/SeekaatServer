import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { OffsetPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';
import { ListEnrollmentsResponseDto } from '../../application/dto/list-enrollments-response.dto';
import { ListCertificatesResponseDto } from '../../application/dto/list-certificates-response.dto';
import { EnrollmentService } from '../../application/services/enrollment.service';
import { CertificateService } from '../../application/services/certificate.service';

@ApiTags('students')
@Controller('students/me')
export class StudentsController {
  constructor(
    private readonly enrollmentService: EnrollmentService,
    private readonly certificateService: CertificateService,
  ) {}

  @Get('enrollments')
  @ApiOperation({ summary: "List the current student's enrollments" })
  @ApiResponse({ status: 200, type: ListEnrollmentsResponseDto })
  listEnrollments(
    @CurrentUser() user: JwtPayload,
    @Query() query: OffsetPaginationQueryDto,
  ): Promise<ListEnrollmentsResponseDto> {
    return this.enrollmentService.listMine(user.sub, query);
  }

  @Get('certificates')
  @ApiOperation({ summary: "List the current student's issued certificates" })
  @ApiResponse({ status: 200, type: ListCertificatesResponseDto })
  listCertificates(
    @CurrentUser() user: JwtPayload,
    @Query() query: OffsetPaginationQueryDto,
  ): Promise<ListCertificatesResponseDto> {
    return this.certificateService.listMine(user.sub, query);
  }
}
