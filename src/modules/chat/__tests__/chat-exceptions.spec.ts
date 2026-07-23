import { HttpStatus } from '@nestjs/common';
import { ConversationNotFoundException } from '../domain/exceptions/conversation-not-found.exception';
import { CourseNotFoundException } from '../domain/exceptions/course-not-found.exception';
import { NotEnrolledException } from '../domain/exceptions/not-enrolled.exception';
import { EscalationNotFoundException } from '../domain/exceptions/escalation-not-found.exception';
import { EscalationNotOpenException } from '../domain/exceptions/escalation-not-open.exception';

describe('chat domain exceptions', () => {
  it('ConversationNotFoundException maps to 404', () => {
    const error = new ConversationNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Conversation');
  });

  it('CourseNotFoundException maps to 404', () => {
    const error = new CourseNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Course');
  });

  it('NotEnrolledException maps to 403', () => {
    const error = new NotEnrolledException();
    expect(error.httpStatus).toBe(HttpStatus.FORBIDDEN);
  });

  it('EscalationNotFoundException maps to 404', () => {
    const error = new EscalationNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
  });

  it('EscalationNotOpenException maps to 409', () => {
    const error = new EscalationNotOpenException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
  });
});
