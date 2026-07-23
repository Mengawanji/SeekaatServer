import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../../decorators/public.decorator';
import { CertificateVerificationResponseDto } from '../../application/dto/certificate-verification-response.dto';
import { CertificateService } from '../../application/services/certificate.service';

@ApiTags('certificates')
@Controller('certificates')
export class CertificatesController {
  constructor(private readonly certificateService: CertificateService) {}

  @Get('verify/:code')
  @Public()
  @ApiOperation({
    summary:
      'Publicly verify a certificate by its verification code, no auth required',
  })
  @ApiResponse({ status: 200, type: CertificateVerificationResponseDto })
  @ApiResponse({ status: 404, description: 'Certificate not found' })
  verify(
    @Param('code') code: string,
  ): Promise<CertificateVerificationResponseDto> {
    return this.certificateService.verify(code);
  }
}
