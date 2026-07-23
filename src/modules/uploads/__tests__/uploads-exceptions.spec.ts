import { HttpStatus } from '@nestjs/common';
import { LessonNotFoundException } from '../domain/exceptions/lesson-not-found.exception';
import { AssetNotFoundException } from '../domain/exceptions/asset-not-found.exception';
import { InvalidUploadContentTypeException } from '../domain/exceptions/invalid-upload-content-type.exception';
import { UploadTooLargeException } from '../domain/exceptions/upload-too-large.exception';
import { UploadAlreadyCompletedException } from '../domain/exceptions/upload-already-completed.exception';

describe('uploads domain exceptions', () => {
  it('LessonNotFoundException maps to 404', () => {
    const error = new LessonNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Lesson');
  });

  it('AssetNotFoundException maps to 404', () => {
    const error = new AssetNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Asset');
  });

  it('InvalidUploadContentTypeException maps to 422 and lists allowed types', () => {
    const error = new InvalidUploadContentTypeException(['application/pdf']);
    expect(error.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(error.message).toContain('application/pdf');
  });

  it('UploadTooLargeException maps to 422 and includes the limit', () => {
    const error = new UploadTooLargeException(1024);
    expect(error.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(error.message).toContain('1024');
  });

  it('UploadAlreadyCompletedException maps to 409', () => {
    const error = new UploadAlreadyCompletedException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(error.message).toContain('already been completed');
  });
});
