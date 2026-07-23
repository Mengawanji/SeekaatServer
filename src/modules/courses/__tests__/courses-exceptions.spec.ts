import { HttpStatus } from '@nestjs/common';
import { CategoryNotFoundException } from '../domain/exceptions/category-not-found.exception';
import { CategoryNameAlreadyExistsException } from '../domain/exceptions/category-name-already-exists.exception';
import { CourseNotFoundException } from '../domain/exceptions/course-not-found.exception';
import { CourseEditLockedException } from '../domain/exceptions/course-edit-locked.exception';
import { CourseNotDraftException } from '../domain/exceptions/course-not-draft.exception';
import { CourseSubmissionIncompleteException } from '../domain/exceptions/course-submission-incomplete.exception';
import { CourseNotInReviewException } from '../domain/exceptions/course-not-in-review.exception';
import { CourseNotPublishedException } from '../domain/exceptions/course-not-published.exception';
import { ReviewNotEligibleException } from '../domain/exceptions/review-not-eligible.exception';
import { ReviewAlreadyExistsException } from '../domain/exceptions/review-already-exists.exception';
import { ReviewNotFoundException } from '../domain/exceptions/review-not-found.exception';

describe('courses domain exceptions', () => {
  it('CategoryNotFoundException maps to 404', () => {
    const error = new CategoryNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Category');
  });

  it('CategoryNameAlreadyExistsException maps to 409', () => {
    const error = new CategoryNameAlreadyExistsException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(error.message).toContain('already exists');
  });

  it('CourseNotFoundException maps to 404', () => {
    const error = new CourseNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Course');
  });

  it('CourseEditLockedException maps to 409', () => {
    const error = new CourseEditLockedException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(error.message).toContain('awaiting review');
  });

  it('CourseNotDraftException maps to 409', () => {
    const error = new CourseNotDraftException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(error.message).toContain('draft');
  });

  it('CourseSubmissionIncompleteException maps to 422', () => {
    const error = new CourseSubmissionIncompleteException();
    expect(error.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(error.message).toContain('section');
  });

  it('CourseNotInReviewException maps to 409', () => {
    const error = new CourseNotInReviewException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(error.message).toContain('not awaiting review');
  });

  it('CourseNotPublishedException maps to 409', () => {
    const error = new CourseNotPublishedException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(error.message).toContain('published');
  });

  it('ReviewNotEligibleException maps to 403', () => {
    const error = new ReviewNotEligibleException();
    expect(error.httpStatus).toBe(HttpStatus.FORBIDDEN);
    expect(error.message).toContain('purchase');
  });

  it('ReviewAlreadyExistsException maps to 409', () => {
    const error = new ReviewAlreadyExistsException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(error.message).toContain('already reviewed');
  });

  it('ReviewNotFoundException maps to 404', () => {
    const error = new ReviewNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Review');
  });
});
