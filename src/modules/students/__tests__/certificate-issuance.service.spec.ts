import { CertificateIssuanceService } from '../application/services/certificate-issuance.service';
import { ICertificateRepository } from '../domain/repositories/certificate.repository.interface';
import { IEnrollmentRepository } from '../domain/repositories/enrollment.repository.interface';
import { ICertificatePdfGenerator } from '../../students/infrastructure/external/pdf/certificate-pdf-generator.interface';
import { ICertificateStorageClient } from '../../students/infrastructure/external/storage/certificate-storage-client.interface';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { EnrollmentCompletedEvent } from '../domain/events/enrollment-completed.event';

jest.mock('../../../utils/nanoid.util', () => ({
  generateVerificationCode: jest.fn(() => 'GENERATED-CODE'),
}));

describe('CertificateIssuanceService', () => {
  let service: CertificateIssuanceService;
  let certificateRepository: jest.Mocked<ICertificateRepository>;
  let enrollmentRepository: jest.Mocked<IEnrollmentRepository>;
  let pdfGenerator: jest.Mocked<ICertificatePdfGenerator>;
  let storageClient: jest.Mocked<ICertificateStorageClient>;
  let eventPublisher: jest.Mocked<EventPublisherService>;

  const certificateContext = {
    studentId: 'student-1',
    courseId: 'course-1',
    studentName: 'Ada Lovelace',
    courseTitle: 'TypeScript 101',
  };

  beforeEach(() => {
    certificateRepository = {
      findByEnrollmentId: jest.fn(),
      findByVerificationCode: jest.fn(),
      listByStudent: jest.fn(),
      create: jest.fn(),
      findCompletedWithoutCertificate: jest.fn(),
    };
    enrollmentRepository = {
      findById: jest.fn(),
      listByStudent: jest.fn(),
      createFromPurchase: jest.fn(),
      findCertificateContext: jest.fn().mockResolvedValue(certificateContext),
    };
    pdfGenerator = {
      generate: jest.fn().mockResolvedValue(Buffer.from('pdf-bytes')),
    };
    storageClient = {
      upload: jest
        .fn()
        .mockResolvedValue('https://cdn.example/certificates/enrollment-1.pdf'),
    };
    eventPublisher = {
      publish: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;

    service = new CertificateIssuanceService(
      certificateRepository,
      enrollmentRepository,
      pdfGenerator,
      storageClient,
      eventPublisher,
    );
  });

  describe('issueForEnrollment (exit criterion: exactly one Certificate, idempotently)', () => {
    it('is a no-op when a certificate already exists for the enrollment', async () => {
      certificateRepository.findByEnrollmentId.mockResolvedValue({
        id: 'certificate-1',
        enrollmentId: 'enrollment-1',
        verificationCode: 'EXISTING',
        pdfUrl: 'https://cdn.example/certificates/enrollment-1.pdf',
        issuedAt: new Date(),
      });

      await service.issueForEnrollment('enrollment-1');

      expect(pdfGenerator.generate).not.toHaveBeenCalled();
      expect(certificateRepository.create).not.toHaveBeenCalled();
      expect(eventPublisher.publish).not.toHaveBeenCalled();
    });

    it('logs and no-ops when the enrollment context cannot be found', async () => {
      certificateRepository.findByEnrollmentId.mockResolvedValue(null);
      enrollmentRepository.findCertificateContext.mockResolvedValue(null);

      await service.issueForEnrollment('enrollment-1');

      expect(pdfGenerator.generate).not.toHaveBeenCalled();
      expect(certificateRepository.create).not.toHaveBeenCalled();
    });

    it('generates the PDF, uploads it, creates the Certificate, and publishes EnrollmentCompletedEvent exactly once', async () => {
      certificateRepository.findByEnrollmentId.mockResolvedValue(null);
      certificateRepository.create.mockResolvedValue({
        id: 'certificate-1',
        enrollmentId: 'enrollment-1',
        verificationCode: 'GENERATED-CODE',
        pdfUrl: 'https://cdn.example/certificates/enrollment-1.pdf',
        issuedAt: new Date(),
      });

      await service.issueForEnrollment('enrollment-1');

      expect(pdfGenerator.generate).toHaveBeenCalledWith(
        expect.objectContaining({
          studentName: 'Ada Lovelace',
          courseTitle: 'TypeScript 101',
          verificationCode: 'GENERATED-CODE',
        }),
      );
      expect(storageClient.upload).toHaveBeenCalledWith(
        'certificates/enrollment-1.pdf',
        Buffer.from('pdf-bytes'),
      );
      expect(certificateRepository.create).toHaveBeenCalledWith({
        enrollmentId: 'enrollment-1',
        verificationCode: 'GENERATED-CODE',
        pdfUrl: 'https://cdn.example/certificates/enrollment-1.pdf',
      });
      expect(eventPublisher.publish).toHaveBeenCalledTimes(1);
      expect(eventPublisher.publish).toHaveBeenCalledWith(
        new EnrollmentCompletedEvent(
          'enrollment-1',
          'student-1',
          'course-1',
          'certificate-1',
        ),
      );
    });

    it('does not publish the event when it lost a concurrent creation race', async () => {
      certificateRepository.findByEnrollmentId.mockResolvedValue(null);
      // The unique-constraint-guarded repository returns the *winner's* row
      // (a different verificationCode than the one this call generated).
      certificateRepository.create.mockResolvedValue({
        id: 'certificate-1',
        enrollmentId: 'enrollment-1',
        verificationCode: 'WINNER-CODE',
        pdfUrl: 'https://cdn.example/certificates/enrollment-1.pdf',
        issuedAt: new Date(),
      });

      await service.issueForEnrollment('enrollment-1');

      expect(eventPublisher.publish).not.toHaveBeenCalled();
    });
  });

  describe('sweepMissingCertificates (safety-net sweep)', () => {
    it('issues certificates for every completed-but-uncertified enrollment found', async () => {
      certificateRepository.findCompletedWithoutCertificate.mockResolvedValue([
        { enrollmentId: 'enrollment-1' },
        { enrollmentId: 'enrollment-2' },
      ]);
      certificateRepository.findByEnrollmentId.mockResolvedValue(null);
      certificateRepository.create.mockResolvedValue({
        id: 'certificate-x',
        enrollmentId: 'enrollment-1',
        verificationCode: 'GENERATED-CODE',
        pdfUrl: 'https://cdn.example/x.pdf',
        issuedAt: new Date(),
      });

      const count = await service.sweepMissingCertificates();

      expect(count).toBe(2);
      expect(certificateRepository.findByEnrollmentId).toHaveBeenCalledTimes(2);
    });
  });
});
