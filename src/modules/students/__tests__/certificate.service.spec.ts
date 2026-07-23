import { CertificateService } from '../application/services/certificate.service';
import { ICertificateRepository } from '../domain/repositories/certificate.repository.interface';
import { CertificateNotFoundException } from '../domain/exceptions/certificate-not-found.exception';

describe('CertificateService', () => {
  let service: CertificateService;
  let certificateRepository: jest.Mocked<ICertificateRepository>;

  beforeEach(() => {
    certificateRepository = {
      findByEnrollmentId: jest.fn(),
      findByVerificationCode: jest.fn(),
      listByStudent: jest.fn(),
      create: jest.fn(),
      findCompletedWithoutCertificate: jest.fn(),
    };

    service = new CertificateService(certificateRepository);
  });

  describe('listMine', () => {
    it("paginates the student's certificates with course summaries", async () => {
      certificateRepository.listByStudent.mockResolvedValue({
        data: [
          {
            id: 'certificate-1',
            enrollmentId: 'enrollment-1',
            verificationCode: 'ABC123',
            pdfUrl: 'https://cdn.example/certificates/enrollment-1.pdf',
            issuedAt: new Date(),
            course: {
              id: 'course-1',
              title: 'TypeScript 101',
              slug: 'typescript-101',
              thumbnailUrl: null,
            },
          },
        ],
        total: 1,
      });

      const result = await service.listMine('student-1', {
        page: 1,
        limit: 20,
      });

      expect(certificateRepository.listByStudent).toHaveBeenCalledWith(
        'student-1',
        1,
        20,
      );
      expect(result.data).toHaveLength(1);
      expect(result.data[0].verificationCode).toBe('ABC123');
    });
  });

  describe('verify (public, no auth)', () => {
    it('throws CertificateNotFoundException for an unknown code', async () => {
      certificateRepository.findByVerificationCode.mockResolvedValue(null);

      await expect(service.verify('does-not-exist')).rejects.toThrow(
        CertificateNotFoundException,
      );
    });

    it('returns the verification payload for a known code', async () => {
      certificateRepository.findByVerificationCode.mockResolvedValue({
        verificationCode: 'ABC123',
        pdfUrl: 'https://cdn.example/certificates/enrollment-1.pdf',
        issuedAt: new Date(),
        studentName: 'Ada Lovelace',
        courseTitle: 'TypeScript 101',
      });

      const result = await service.verify('ABC123');
      expect(result.studentName).toBe('Ada Lovelace');
      expect(result.courseTitle).toBe('TypeScript 101');
    });
  });
});
