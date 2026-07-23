/** Normalized shape handed from GoogleStrategy.validate() to the controller via `req.user`. */
export interface GoogleProfile {
  providerAccountId: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
}
