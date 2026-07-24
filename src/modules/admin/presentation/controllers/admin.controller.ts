import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../../../decorators/roles.decorator';
import { AdminReportsOverviewResponseDto } from '../../application/dto/admin-reports-overview-response.dto';
import { AdminOrchestrationService } from '../../application/services/admin-orchestration.service';

@ApiTags('admin')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly adminOrchestrationService: AdminOrchestrationService,
  ) {}

  @Get('reports/overview')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary:
      'Admin: platform-wide KPIs — total users, active courses, revenue, open escalations',
  })
  @ApiResponse({ status: 200, type: AdminReportsOverviewResponseDto })
  @ApiResponse({ status: 403, description: 'Caller is not an admin' })
  getReportsOverview(): Promise<AdminReportsOverviewResponseDto> {
    return this.adminOrchestrationService.getReportsOverview();
  }
}
