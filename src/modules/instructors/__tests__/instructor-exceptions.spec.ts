import { HttpStatus } from '@nestjs/common';
import { InstructorApplicationNotFoundException } from '../domain/exceptions/instructor-application-not-found.exception';
import { InstructorApplicationPendingException } from '../domain/exceptions/instructor-application-pending.exception';
import { InstructorApplicationNotPendingException } from '../domain/exceptions/instructor-application-not-pending.exception';
import { AlreadyApprovedInstructorException } from '../domain/exceptions/already-approved-instructor.exception';

describe('instructors domain exceptions', () => {
  it('InstructorApplicationNotFoundException maps to 404', () => {
    const error = new InstructorApplicationNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('not found');
  });

  it('InstructorApplicationPendingException maps to 409', () => {
    const error = new InstructorApplicationPendingException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(error.message).toContain('awaiting review');
  });

  it('InstructorApplicationNotPendingException maps to 409', () => {
    const error = new InstructorApplicationNotPendingException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(error.message).toContain('already been reviewed');
  });

  it('AlreadyApprovedInstructorException maps to 409', () => {
    const error = new AlreadyApprovedInstructorException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(error.message).toContain('already an approved instructor');
  });
});
