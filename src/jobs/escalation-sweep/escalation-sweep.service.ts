import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EscalationExpirySweepService } from '../../modules/chat/application/services/escalation-expiry-sweep.service';

/**
 * `jobs/escalation-sweep` (folder-structure.md): "marks OPEN escalations
 * past expiresAt as EXPIRED" (architecture.md §6.6). Same shape as
 * `jobs/certificate-issuance`'s sweep (Phase 7) — runs in the API process
 * via `ScheduleModule`, not the separate worker process (coding-standards.md
 * §10 reserves that specifically for FFmpeg transcode + embedding jobs).
 */
@Injectable()
export class EscalationSweepService {
  private readonly logger = new Logger(EscalationSweepService.name);

  constructor(
    private readonly escalationExpirySweepService: EscalationExpirySweepService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async sweep(): Promise<void> {
    const processed = await this.escalationExpirySweepService.sweepExpired();
    if (processed > 0) {
      this.logger.log(
        `Expired ${processed} escalation(s) past their 7-day window`,
      );
    }
  }
}
