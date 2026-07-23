import { Module } from '@nestjs/common';
import { StudentsModule } from '../../modules/students/students.module';
import { CertificateIssuanceSweepService } from './certificate-issuance-sweep.service';

/**
 * Imported by `AppModule` (API process), not `WorkerModule` — unlike
 * `jobs/transcode-worker`, this sweep is a lightweight periodic Postgres
 * query, not FFmpeg-style CPU-heavy work, so it doesn't need the separate
 * worker process's isolation (coding-standards.md §10 reserves that
 * specifically for "FFmpeg transcode + embedding jobs").
 */
@Module({
  imports: [StudentsModule],
  providers: [CertificateIssuanceSweepService],
})
export class CertificateIssuanceSweepModule {}
