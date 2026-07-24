import { Role } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { NotificationsGateway } from '../presentation/gateways/notifications.gateway';
import { AppConfigService } from '../../../config/app-config.service';

describe('NotificationsGateway', () => {
  let gateway: NotificationsGateway;
  let jwtService: jest.Mocked<JwtService>;
  let appConfig: jest.Mocked<AppConfigService>;
  let server: { to: jest.Mock };
  let room: { emit: jest.Mock };

  function makeSocket(overrides: Record<string, unknown> = {}) {
    return {
      id: 'socket-1',
      handshake: { auth: {}, headers: {} },
      data: {} as { user?: { sub: string; email?: string; role: Role } },
      disconnect: jest.fn(),
      join: jest.fn(),
      emit: jest.fn(),
      ...overrides,
    };
  }

  beforeEach(() => {
    jwtService = { verify: jest.fn() } as unknown as jest.Mocked<JwtService>;
    appConfig = {
      jwt: { accessSecret: 'secret' },
    } as unknown as jest.Mocked<AppConfigService>;

    gateway = new NotificationsGateway(jwtService, appConfig);

    room = { emit: jest.fn() };
    server = { to: jest.fn().mockReturnValue(room) };
    gateway.server = server as never;
  });

  describe('handleConnection', () => {
    it('disconnects a socket with no bearer token', () => {
      const client = makeSocket();
      gateway.handleConnection(client as never);
      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(client.join).not.toHaveBeenCalled();
    });

    it('disconnects a socket with an invalid/expired token', () => {
      jwtService.verify.mockImplementation(() => {
        throw new Error('invalid');
      });
      const client = makeSocket({
        handshake: { auth: { token: 'bad' }, headers: {} },
      });

      gateway.handleConnection(client as never);

      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(client.join).not.toHaveBeenCalled();
    });

    it('authenticates and auto-joins the user room for a valid token', () => {
      jwtService.verify.mockReturnValue({
        sub: 'student-1',
        email: 'a@b.com',
        role: Role.STUDENT,
      });
      const client = makeSocket({
        handshake: { auth: { token: 'good' }, headers: {} },
      });

      gateway.handleConnection(client as never);

      expect(client.disconnect).not.toHaveBeenCalled();
      expect(client.data.user).toEqual({
        sub: 'student-1',
        email: 'a@b.com',
        role: Role.STUDENT,
      });
      expect(client.join).toHaveBeenCalledWith('user:student-1');
    });

    it('falls back to the Authorization header when handshake.auth.token is absent', () => {
      jwtService.verify.mockReturnValue({
        sub: 'student-1',
        email: 'a@b.com',
        role: Role.STUDENT,
      });
      const client = makeSocket({
        handshake: { auth: {}, headers: { authorization: 'Bearer good' } },
      });

      gateway.handleConnection(client as never);

      expect(client.disconnect).not.toHaveBeenCalled();
      expect(client.join).toHaveBeenCalledWith('user:student-1');
    });
  });

  describe('emitNotificationNew (INotificationsRealtimeGateway port)', () => {
    it("emits notification:new to the recipient's room", () => {
      gateway.emitNotificationNew('student-1', {
        id: 'notification-1',
        type: 'CERTIFICATE_ISSUED',
        title: 'Your certificate is ready',
        body: 'Congrats!',
        metadata: { courseId: 'course-1' },
      });

      expect(server.to).toHaveBeenCalledWith('user:student-1');
      expect(room.emit).toHaveBeenCalledWith('notification:new', {
        id: 'notification-1',
        type: 'CERTIFICATE_ISSUED',
        title: 'Your certificate is ready',
        body: 'Congrats!',
        metadata: { courseId: 'course-1' },
      });
    });
  });
});
