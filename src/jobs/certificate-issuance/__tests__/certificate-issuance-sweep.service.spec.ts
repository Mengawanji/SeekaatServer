import { CertificateIssuanceSweepService } from '../certificate-issuance-sweep.service';
import { CertificateIssuanceService } from '../../../modules/students/application/services/certificate-issuance.service';

describe('CertificateIssuanceSweepService', () => {
  let service: CertificateIssuanceSweepService;
  let certificateIssuanceService: jest.Mocked<CertificateIssuanceService>;

  beforeEach(() => {
    certificateIssuanceService = {
      issueForEnrollment: jest.fn(),
      sweepMissingCertificates: jest.fn(),
    } as unknown as jest.Mocked<CertificateIssuanceService>;

    service = new CertificateIssuanceSweepService(certificateIssuanceService);
  });

  it('delegates to CertificateIssuanceService.sweepMissingCertificates', async () => {
    certificateIssuanceService.sweepMissingCertificates.mockResolvedValue(3);

    await service.sweep();

    expect(
      certificateIssuanceService.sweepMissingCertificates,
    ).toHaveBeenCalledTimes(1);
  });

  it('does not log when there is nothing to sweep', async () => {
    certificateIssuanceService.sweepMissingCertificates.mockResolvedValue(0);

    await expect(service.sweep()).resolves.toBeUndefined();
  });
});
