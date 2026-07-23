import { Module } from '@nestjs/common';
import { ChatModule } from '../../modules/chat/chat.module';
import { EscalationSweepService } from './escalation-sweep.service';

/** Imported by `AppModule` (API process) — see `EscalationSweepService`'s header comment. */
@Module({
  imports: [ChatModule],
  providers: [EscalationSweepService],
})
export class EscalationSweepModule {}
