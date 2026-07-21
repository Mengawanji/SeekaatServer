import { HttpStatus } from '@nestjs/common';

/**
 * Base class for all domain-specific exceptions thrown from application
 * services. Never `throw new Error(...)` for an expected domain failure —
 * extend this instead so the global exception filter can map it to the
 * correct HTTP status (coding-standards.md §4).
 */
export abstract class DomainException extends Error {
  abstract readonly httpStatus: HttpStatus;

  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
  }
}
