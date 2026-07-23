import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CertificateIssuanceService } from '../../modules/students/application/services/certificate-issuance.service';

/**
 * Safety-net sweep (folder-structure.md: `jobs/certificate-issuance/`,
 * "safety-net sweep in case event-driven issuance is missed"). The primary
 * issuance path (`ProgressService` → `CertificateIssuanceService`, on the
 * transaction that flips `Enrollment.completedAt`) already guarantees
 * exactly-one-certificate under normal operation; this sweep only catches
 * the narrow crash window between that transaction committing and the
 * certificate's (necessarily non-transactional) PDF/S3 step finishing.
 */
@Injectable()
export class CertificateIssuanceSweepService {
  private readonly logger = new Logger(CertificateIssuanceSweepService.name);

  constructor(
    private readonly certificateIssuanceService: CertificateIssuanceService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async sweep(): Promise<void> {
    const processed =
      await this.certificateIssuanceService.sweepMissingCertificates();
    if (processed > 0) {
      this.logger.log(
        `Issued certificates for ${processed} previously-uncertified enrollment(s)`,
      );
    }
  }
}
