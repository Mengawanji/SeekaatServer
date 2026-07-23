import { LogoutService } from '../application/services/logout.service';
import { TokenService } from '../application/services/token.service';

describe('LogoutService', () => {
  let service: LogoutService;
  let tokenService: jest.Mocked<
    Pick<TokenService, 'revokeSessionByToken' | 'revokeAllSessions'>
  >;

  beforeEach(() => {
    tokenService = {
      revokeSessionByToken: jest.fn(),
      revokeAllSessions: jest.fn(),
    };
    service = new LogoutService(tokenService as unknown as TokenService);
  });

  describe('logout', () => {
    it('revokes the session when a refresh token is present', async () => {
      const result = await service.logout('raw-token', 'user-1');
      expect(tokenService.revokeSessionByToken).toHaveBeenCalledWith(
        'raw-token',
        'user-1',
      );
      expect(result.message).toContain('Logged out');
    });

    it('is idempotent when no refresh token cookie is present', async () => {
      const result = await service.logout(undefined, 'user-1');
      expect(tokenService.revokeSessionByToken).not.toHaveBeenCalled();
      expect(result.message).toContain('Logged out');
    });
  });

  describe('logoutAll', () => {
    it('revokes every session for the user', async () => {
      const result = await service.logoutAll('user-1');
      expect(tokenService.revokeAllSessions).toHaveBeenCalledWith('user-1');
      expect(result.message).toContain('all devices');
    });
  });
});
