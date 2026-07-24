import { ConversationStatus, Role } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { CommandBus } from '@nestjs/cqrs';
import { ChatGateway } from '../presentation/gateways/chat.gateway';
import { AppConfigService } from '../../../config/app-config.service';
import { IConversationRepository } from '../domain/repositories/conversation.repository.interface';
import { IMessageSendRateLimiter } from '../infrastructure/rate-limit/message-send-rate-limiter.interface';
import { SendMessageCommand } from '../application/commands/send-message/send-message.command';

describe('ChatGateway', () => {
  let gateway: ChatGateway;
  let jwtService: jest.Mocked<JwtService>;
  let appConfig: jest.Mocked<AppConfigService>;
  let commandBus: jest.Mocked<CommandBus>;
  let conversationRepository: jest.Mocked<IConversationRepository>;
  let rateLimiter: jest.Mocked<IMessageSendRateLimiter>;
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

  const conversationWithCourse = {
    id: 'conversation-1',
    studentId: 'student-1',
    courseId: 'course-1',
    status: ConversationStatus.ACTIVE,
    createdAt: new Date(),
    updatedAt: new Date(),
    course: {
      id: 'course-1',
      title: 'TypeScript 101',
      instructorId: 'instructor-1',
    },
  };

  beforeEach(() => {
    jwtService = { verify: jest.fn() } as unknown as jest.Mocked<JwtService>;
    appConfig = {
      jwt: { accessSecret: 'secret' },
    } as unknown as jest.Mocked<AppConfigService>;
    commandBus = { execute: jest.fn() } as unknown as jest.Mocked<CommandBus>;
    conversationRepository = {
      findById: jest.fn(),
      findByIdWithCourse: jest.fn().mockResolvedValue(conversationWithCourse),
      getOrCreate: jest.fn(),
      markEscalated: jest.fn(),
      reactivateIfResolved: jest.fn(),
    };
    rateLimiter = { isAllowed: jest.fn().mockResolvedValue(true) };

    gateway = new ChatGateway(
      jwtService,
      appConfig,
      commandBus,
      conversationRepository,
      rateLimiter,
    );

    room = { emit: jest.fn() };
    server = { to: jest.fn().mockReturnValue(room) };
    gateway.server = server as never;
  });

  describe('handleConnection', () => {
    it('disconnects a socket with no bearer token', () => {
      const client = makeSocket();
      gateway.handleConnection(client as never);
      expect(client.disconnect).toHaveBeenCalledWith(true);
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
    });

    it('attaches the decoded user for a valid token', () => {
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
    });
  });

  describe('handleConversationJoin', () => {
    it('disconnects an unauthenticated socket', async () => {
      const client = makeSocket();
      await gateway.handleConversationJoin(client as never, {
        conversationId: 'conversation-1',
      });
      expect(client.disconnect).toHaveBeenCalledWith(true);
    });

    it('does not join when the conversation does not exist', async () => {
      conversationRepository.findByIdWithCourse.mockResolvedValue(null);
      const client = makeSocket({
        data: { user: { sub: 'student-1', role: Role.STUDENT } },
      });

      await gateway.handleConversationJoin(client as never, {
        conversationId: 'conversation-1',
      });

      expect(client.join).not.toHaveBeenCalled();
    });

    it('does not join an unrelated student', async () => {
      const client = makeSocket({
        data: { user: { sub: 'someone-else', role: Role.STUDENT } },
      });

      await gateway.handleConversationJoin(client as never, {
        conversationId: 'conversation-1',
      });

      expect(client.join).not.toHaveBeenCalled();
    });

    it('joins the owning student and acks conversation:joined', async () => {
      const client = makeSocket({
        data: { user: { sub: 'student-1', role: Role.STUDENT } },
      });

      await gateway.handleConversationJoin(client as never, {
        conversationId: 'conversation-1',
      });

      expect(client.join).toHaveBeenCalledWith('conversation:conversation-1');
      expect(client.emit).toHaveBeenCalledWith('conversation:joined', {
        conversationId: 'conversation-1',
      });
    });

    it("joins the course's owning instructor", async () => {
      const client = makeSocket({
        data: { user: { sub: 'instructor-1', role: Role.INSTRUCTOR } },
      });

      await gateway.handleConversationJoin(client as never, {
        conversationId: 'conversation-1',
      });

      expect(client.join).toHaveBeenCalledWith('conversation:conversation-1');
    });
  });

  describe('handleMessageSend', () => {
    it('disconnects an unauthenticated socket', async () => {
      const client = makeSocket();
      await gateway.handleMessageSend(client as never, {
        conversationId: 'conversation-1',
        content: 'hi',
      });
      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(commandBus.execute).not.toHaveBeenCalled();
    });

    it('emits a rate-limit error and does not dispatch the command when throttled', async () => {
      rateLimiter.isAllowed.mockResolvedValue(false);
      const client = makeSocket({
        data: { user: { sub: 'student-1', role: Role.STUDENT } },
      });

      await gateway.handleMessageSend(client as never, {
        conversationId: 'conversation-1',
        content: 'hi',
      });

      expect(commandBus.execute).not.toHaveBeenCalled();
      expect(client.emit).toHaveBeenCalledWith(
        'error',
        expect.objectContaining({
          message: expect.stringContaining('Rate limit'),
        }),
      );
    });

    it('dispatches SendMessageCommand, streams onToken as message:chunk, and broadcasts message:complete + escalation:created to the room', async () => {
      commandBus.execute.mockImplementation((command: unknown) => {
        (command as SendMessageCommand).onToken('Hello');
        return Promise.resolve({
          userMessage: { id: 'message-1' },
          assistantMessage: { id: 'assistant-1', confidenceScore: 2.5 },
          escalation: { id: 'escalation-1' },
        });
      });
      const client = makeSocket({
        data: { user: { sub: 'student-1', role: Role.STUDENT } },
      });

      await gateway.handleMessageSend(client as never, {
        conversationId: 'conversation-1',
        lessonId: 'lesson-1',
        content: 'How does this work?',
      });

      expect(commandBus.execute).toHaveBeenCalledTimes(1);
      const dispatched = commandBus.execute.mock
        .calls[0][0] as SendMessageCommand;
      expect(dispatched).toBeInstanceOf(SendMessageCommand);
      expect(dispatched.conversationId).toBe('conversation-1');
      expect(dispatched.studentId).toBe('student-1');
      expect(dispatched.content).toBe('How does this work?');
      expect(dispatched.lessonId).toBe('lesson-1');
      expect(typeof dispatched.assistantMessageId).toBe('string');

      expect(server.to).toHaveBeenCalledWith('conversation:conversation-1');
      expect(room.emit).toHaveBeenCalledWith('message:chunk', {
        messageId: dispatched.assistantMessageId,
        delta: 'Hello',
      });
      expect(room.emit).toHaveBeenCalledWith('message:complete', {
        messageId: 'assistant-1',
        confidenceScore: 2.5,
      });
      expect(room.emit).toHaveBeenCalledWith('escalation:created', {
        escalationId: 'escalation-1',
      });
    });

    it('does not broadcast escalation:created when the confidence gate clears', async () => {
      commandBus.execute.mockResolvedValue({
        userMessage: { id: 'message-1' },
        assistantMessage: { id: 'assistant-1', confidenceScore: 8 },
        escalation: null,
      });
      const client = makeSocket({
        data: { user: { sub: 'student-1', role: Role.STUDENT } },
      });

      await gateway.handleMessageSend(client as never, {
        conversationId: 'conversation-1',
        content: 'How does this work?',
      });

      expect(room.emit).toHaveBeenCalledWith('message:complete', {
        messageId: 'assistant-1',
        confidenceScore: 8,
      });
      expect(room.emit).not.toHaveBeenCalledWith(
        'escalation:created',
        expect.anything(),
      );
    });
  });

  describe('emitEscalationAnswered (IChatRealtimeGateway port — the cross-instance delivery path)', () => {
    it('emits escalation:answered to the conversation room', () => {
      gateway.emitEscalationAnswered(
        'conversation-1',
        'escalation-1',
        'Here is why',
      );

      expect(server.to).toHaveBeenCalledWith('conversation:conversation-1');
      expect(room.emit).toHaveBeenCalledWith('escalation:answered', {
        escalationId: 'escalation-1',
        instructorAnswer: 'Here is why',
      });
    });
  });
});
