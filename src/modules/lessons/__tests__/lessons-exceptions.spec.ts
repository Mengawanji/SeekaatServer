import { HttpStatus } from '@nestjs/common';
import { SectionNotFoundException } from '../domain/exceptions/section-not-found.exception';
import { LessonNotFoundException } from '../domain/exceptions/lesson-not-found.exception';
import { CourseNotFoundException } from '../domain/exceptions/course-not-found.exception';
import { LessonAccessDeniedException } from '../domain/exceptions/lesson-access-denied.exception';

describe('lessons domain exceptions', () => {
  it('SectionNotFoundException maps to 404', () => {
    const error = new SectionNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Section');
  });

  it('LessonNotFoundException maps to 404', () => {
    const error = new LessonNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Lesson');
  });

  it('CourseNotFoundException maps to 404', () => {
    const error = new CourseNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Course');
  });

  it('LessonAccessDeniedException maps to 403', () => {
    const error = new LessonAccessDeniedException();
    expect(error.httpStatus).toBe(HttpStatus.FORBIDDEN);
    expect(error.message).toContain('enrolled');
  });
});
