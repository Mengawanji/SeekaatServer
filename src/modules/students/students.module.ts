import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
import { StudentsController } from './presentation/controllers/students.controller';
import { EnrollmentsController } from './presentation/controllers/enrollments.controller';
import { CertificatesController } from './presentation/controllers/certificates.controller';
import { EnrollmentService } from './application/services/enrollment.service';
import { ProgressService } from './application/services/progress.service';
import { BookmarkService } from './application/services/bookmark.service';
import { NoteService } from './application/services/note.service';
import { CertificateService } from './application/services/certificate.service';
import { CertificateIssuanceService } from './application/services/certificate-issuance.service';
import { EnrollmentAccessService } from './application/services/enrollment-access.service';
import { PurchaseCompletedConsumer } from './application/events/purchase-completed.consumer';
import { ENROLLMENT_REPOSITORY } from './domain/repositories/enrollment.repository.interface';
import { EnrollmentRepository } from './infrastructure/persistence/enrollment.repository';
import { PROGRESS_REPOSITORY } from './domain/repositories/progress.repository.interface';
import { ProgressRepository } from './infrastructure/persistence/progress.repository';
import { BOOKMARK_REPOSITORY } from './domain/repositories/bookmark.repository.interface';
import { BookmarkRepository } from './infrastructure/persistence/bookmark.repository';
import { NOTE_REPOSITORY } from './domain/repositories/note.repository.interface';
import { NoteRepository } from './infrastructure/persistence/note.repository';
import { CERTIFICATE_REPOSITORY } from './domain/repositories/certificate.repository.interface';
import { CertificateRepository } from './infrastructure/persistence/certificate.repository';
import { COURSE_CONTENT_LOOKUP_REPOSITORY } from './domain/repositories/course-content-lookup.repository.interface';
import { CourseContentLookupRepository } from './infrastructure/persistence/course-content-lookup.repository';
import { CERTIFICATE_PDF_GENERATOR } from './infrastructure/external/pdf/certificate-pdf-generator.interface';
import { PdfkitCertificatePdfGenerator } from './infrastructure/external/pdf/pdfkit-certificate-pdf-generator.service';
import { CERTIFICATE_STORAGE_CLIENT } from './infrastructure/external/storage/certificate-storage-client.interface';
import { S3CertificateStorageClient } from './infrastructure/external/storage/s3-certificate-storage-client.service';

/**
 * `CertificateIssuanceService` is exported for `jobs/certificate-issuance`'s
 * safety-net sweep (folder-structure.md) to reuse — that module imports
 * `StudentsModule` rather than re-wiring the PDF/S3/repository providers.
 */
@Module({
  imports: [QueuesModule],
  controllers: [
    StudentsController,
    EnrollmentsController,
    CertificatesController,
  ],
  providers: [
    EnrollmentService,
    ProgressService,
    BookmarkService,
    NoteService,
    CertificateService,
    CertificateIssuanceService,
    EnrollmentAccessService,
    PurchaseCompletedConsumer,
    { provide: ENROLLMENT_REPOSITORY, useClass: EnrollmentRepository },
    { provide: PROGRESS_REPOSITORY, useClass: ProgressRepository },
    { provide: BOOKMARK_REPOSITORY, useClass: BookmarkRepository },
    { provide: NOTE_REPOSITORY, useClass: NoteRepository },
    { provide: CERTIFICATE_REPOSITORY, useClass: CertificateRepository },
    {
      provide: COURSE_CONTENT_LOOKUP_REPOSITORY,
      useClass: CourseContentLookupRepository,
    },
    {
      provide: CERTIFICATE_PDF_GENERATOR,
      useClass: PdfkitCertificatePdfGenerator,
    },
    {
      provide: CERTIFICATE_STORAGE_CLIENT,
      useClass: S3CertificateStorageClient,
    },
  ],
  exports: [CertificateIssuanceService],
})
export class StudentsModule {}
