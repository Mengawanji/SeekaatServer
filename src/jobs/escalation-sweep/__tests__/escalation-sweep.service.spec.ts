import { EscalationSweepService } from '../escalation-sweep.service';
import { EscalationExpirySweepService } from '../../../modules/chat/application/services/escalation-expiry-sweep.service';

describe('EscalationSweepService', () => {
  let service: EscalationSweepService;
  let escalationExpirySweepService: jest.Mocked<EscalationExpirySweepService>;

  beforeEach(() => {
    escalationExpirySweepService = {
      sweepExpired: jest.fn(),
    } as unknown as jest.Mocked<EscalationExpirySweepService>;

    service = new EscalationSweepService(escalationExpirySweepService);
  });

  it('delegates to EscalationExpirySweepService.sweepExpired', async () => {
    escalationExpirySweepService.sweepExpired.mockResolvedValue(2);

    await service.sweep();

    expect(escalationExpirySweepService.sweepExpired).toHaveBeenCalledTimes(1);
  });

  it('does not log when there is nothing to sweep', async () => {
    escalationExpirySweepService.sweepExpired.mockResolvedValue(0);

    await expect(service.sweep()).resolves.toBeUndefined();
  });
});
