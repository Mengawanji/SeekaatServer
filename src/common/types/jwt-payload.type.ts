import { Role } from '@prisma/client';

/** Claims encoded in the access token. Verified/decoded by JwtAuthGuard. */
export interface JwtPayload {
  sub: string; // User.id
  email: string;
  role: Role;
}
