import { HttpStatus } from '@nestjs/common';
import { EnrollmentNotFoundException } from '../domain/exceptions/enrollment-not-found.exception';
import { LessonNotFoundException } from '../domain/exceptions/lesson-not-found.exception';
import { CertificateNotFoundException } from '../domain/exceptions/certificate-not-found.exception';

describe('students domain exceptions', () => {
  it('EnrollmentNotFoundException maps to 404', () => {
    const error = new EnrollmentNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Enrollment');
  });

  it('LessonNotFoundException maps to 404', () => {
    const error = new LessonNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Lesson');
  });

  it('CertificateNotFoundException maps to 404', () => {
    const error = new CertificateNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Certificate');
  });
});
