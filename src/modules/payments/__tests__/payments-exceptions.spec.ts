import { HttpStatus } from '@nestjs/common';
import { CourseNotFoundException } from '../domain/exceptions/course-not-found.exception';
import { CourseAlreadyPurchasedException } from '../domain/exceptions/course-already-purchased.exception';
import { PurchaseNotFoundException } from '../domain/exceptions/purchase-not-found.exception';
import { PurchaseNotRefundableException } from '../domain/exceptions/purchase-not-refundable.exception';
import { RefundWindowExpiredException } from '../domain/exceptions/refund-window-expired.exception';
import { RefundAlreadyRequestedException } from '../domain/exceptions/refund-already-requested.exception';
import { RefundNotFoundException } from '../domain/exceptions/refund-not-found.exception';
import { RefundNotPendingException } from '../domain/exceptions/refund-not-pending.exception';
import { InvalidWebhookSignatureException } from '../domain/exceptions/invalid-webhook-signature.exception';

describe('payments domain exceptions', () => {
  it('CourseNotFoundException maps to 404', () => {
    const error = new CourseNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Course');
  });

  it('CourseAlreadyPurchasedException maps to 409', () => {
    const error = new CourseAlreadyPurchasedException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
  });

  it('PurchaseNotFoundException maps to 404', () => {
    const error = new PurchaseNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
    expect(error.message).toContain('Purchase');
  });

  it('PurchaseNotRefundableException maps to 422', () => {
    const error = new PurchaseNotRefundableException();
    expect(error.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
  });

  it('RefundWindowExpiredException maps to 422 (exit criterion)', () => {
    const error = new RefundWindowExpiredException();
    expect(error.httpStatus).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
  });

  it('RefundAlreadyRequestedException maps to 409', () => {
    const error = new RefundAlreadyRequestedException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
  });

  it('RefundNotFoundException maps to 404', () => {
    const error = new RefundNotFoundException();
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND);
  });

  it('RefundNotPendingException maps to 409', () => {
    const error = new RefundNotPendingException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
  });

  it('InvalidWebhookSignatureException maps to 400', () => {
    const error = new InvalidWebhookSignatureException();
    expect(error.httpStatus).toBe(HttpStatus.BAD_REQUEST);
  });
});
