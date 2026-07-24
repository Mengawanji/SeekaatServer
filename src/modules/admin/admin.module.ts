import { Module } from '@nestjs/common';
import { AdminController } from './presentation/controllers/admin.controller';
import { AdminOrchestrationService } from './application/services/admin-orchestration.service';
import { ADMIN_REPORTS_REPOSITORY } from './domain/repositories/admin-reports.repository.interface';
import { AdminReportsRepository } from './infrastructure/persistence/admin-reports.repository';

@Module({
  controllers: [AdminController],
  providers: [
    AdminOrchestrationService,
    { provide: ADMIN_REPORTS_REPOSITORY, useClass: AdminReportsRepository },
  ],
})
export class AdminModule {}
