import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type ICertificateRepository,
  CERTIFICATE_REPOSITORY,
} from '../../domain/repositories/certificate.repository.interface';
import {
  type IEnrollmentRepository,
  ENROLLMENT_REPOSITORY,
} from '../../domain/repositories/enrollment.repository.interface';
import {
  type ICertificatePdfGenerator,
  CERTIFICATE_PDF_GENERATOR,
} from '../../infrastructure/external/pdf/certificate-pdf-generator.interface';
import {
  type ICertificateStorageClient,
  CERTIFICATE_STORAGE_CLIENT,
} from '../../infrastructure/external/storage/certificate-storage-client.interface';
import { EnrollmentCompletedEvent } from '../../domain/events/enrollment-completed.event';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { generateVerificationCode } from '../../../../utils/nanoid.util';

const SWEEP_BATCH_SIZE = 100;

/**
 * Issues a `Certificate` for a newly-100%-complete `Enrollment`
 * (implementation-plan.md's Phase 7 exit criterion: "exactly one
 * Certificate, idempotently"). Deliberately called directly from
 * `ProgressService` after its DB transaction commits — not triggered by
 * consuming `EnrollmentCompletedEvent` — because certificate issuance
 * involves external I/O (PDF generation + S3 upload) that must never run
 * inside an open Prisma transaction, and because the "exactly one" guarantee
 * is anchored on `Certificate.enrollmentId`'s unique constraint, not on
 * message-broker delivery semantics.
 */
@Injectable()
export class CertificateIssuanceService {
  private readonly logger = new Logger(CertificateIssuanceService.name);

  constructor(
    @Inject(CERTIFICATE_REPOSITORY)
    private readonly certificateRepository: ICertificateRepository,
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: IEnrollmentRepository,
    @Inject(CERTIFICATE_PDF_GENERATOR)
    private readonly pdfGenerator: ICertificatePdfGenerator,
    @Inject(CERTIFICATE_STORAGE_CLIENT)
    private readonly storageClient: ICertificateStorageClient,
    private readonly eventPublisher: EventPublisherService,
  ) {}

  async issueForEnrollment(enrollmentId: string): Promise<void> {
    const existing =
      await this.certificateRepository.findByEnrollmentId(enrollmentId);
    if (existing) {
      // Idempotent no-op: already issued (e.g. re-run by the safety-net
      // sweep, or a losing side of a rare concurrent-completion race).
      return;
    }

    const context =
      await this.enrollmentRepository.findCertificateContext(enrollmentId);
    if (!context) {
      this.logger.warn(
        `Enrollment ${enrollmentId} not found while issuing its certificate`,
      );
      return;
    }

    const verificationCode = generateVerificationCode();
    const issuedAt = new Date();
    const pdf = await this.pdfGenerator.generate({
      studentName: context.studentName,
      courseTitle: context.courseTitle,
      verificationCode,
      issuedAt,
    });
    const pdfUrl = await this.storageClient.upload(
      `certificates/${enrollmentId}.pdf`,
      pdf,
    );

    const certificate = await this.certificateRepository.create({
      enrollmentId,
      verificationCode,
      pdfUrl,
    });

    // Only the caller that actually won the create race publishes the event
    // (a losing caller gets back the winner's pre-existing row instead, with
    // a different verificationCode) — keeps EnrollmentCompletedEvent to
    // exactly one publish per enrollment even under a concurrent-completion
    // race (belt-and-suspenders alongside the unique-constraint guard).
    if (certificate.verificationCode === verificationCode) {
      await this.eventPublisher.publish(
        new EnrollmentCompletedEvent(
          enrollmentId,
          context.studentId,
          context.courseId,
          certificate.id,
        ),
      );
    }
  }

  /**
   * Safety-net sweep (`jobs/certificate-issuance/`, folder-structure.md) —
   * catches enrollments left `completedAt`-set-but-uncertified by a process
   * crash between the transactional completion write and this service's
   * (necessarily non-transactional) PDF/S3 step. Returns the number of
   * enrollments processed this run.
   */
  async sweepMissingCertificates(
    limit: number = SWEEP_BATCH_SIZE,
  ): Promise<number> {
    const orphaned =
      await this.certificateRepository.findCompletedWithoutCertificate(limit);
    for (const { enrollmentId } of orphaned) {
      await this.issueForEnrollment(enrollmentId);
    }
    return orphaned.length;
  }
}
