import { Inject, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import {
  type IAdminReportsRepository,
  ADMIN_REPORTS_REPOSITORY,
} from '../../domain/repositories/admin-reports.repository.interface';
import { AdminReportsOverviewResponseDto } from '../dto/admin-reports-overview-response.dto';

/**
 * `admin`'s single application service (implementation-plan.md's Phase 12
 * scope, folder-structure.md's "standard module template").
 *
 * The original plan described this service as wrapping every existing
 * admin action (user suspend/reinstate, instructor approve/reject, course
 * approve/reject, refund approve/reject, review removal) behind one shared
 * class. That isn't how those 5 actions are wired: each already lives
 * end-to-end inside its owning module (`users`/`instructors`/`courses`/
 * `payments`), atomically writing its `AuditLog` row in the same Prisma
 * transaction as the state change, built and tested in Phases 2/3/4/8.
 * Rerouting their controllers to call through `admin` would require those
 * modules to import `AdminModule` — a reverse-direction import
 * `dependency-graph.md`'s own Rule forbids ("admin ──────► users,
 * instructors, courses, chat, payments", never the other way) — for zero
 * functional gain, since there's no duplicated business logic across them
 * to consolidate and the atomicity requirement is already met per action.
 * See `dependency-graph.md`'s "Correction found during Phase 12" note.
 *
 * What `admin` actually composes is the one genuinely new, genuinely
 * cross-module capability the module adds: the platform-wide reports
 * endpoint below, which no single owning module could answer on its own.
 */
@Injectable()
export class AdminOrchestrationService {
  constructor(
    @Inject(ADMIN_REPORTS_REPOSITORY)
    private readonly adminReportsRepository: IAdminReportsRepository,
  ) {}

  async getReportsOverview(): Promise<AdminReportsOverviewResponseDto> {
    const overview = await this.adminReportsRepository.getOverview();

    return plainToInstance(AdminReportsOverviewResponseDto, overview, {
      excludeExtraneousValues: true,
    });
  }
}
