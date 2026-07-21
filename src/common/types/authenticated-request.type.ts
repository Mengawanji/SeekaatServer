import { Request } from 'express';
import { JwtPayload } from './jwt-payload.type';

/** Express request shape after JwtAuthGuard has attached the decoded user. */
export interface AuthenticatedRequest extends Request {
  user: JwtPayload;
}
