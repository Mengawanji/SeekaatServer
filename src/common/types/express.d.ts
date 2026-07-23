import { JwtPayload } from './jwt-payload.type';

// `passport` (pulled in by the `auth` module's Google OAuth strategy) also
// globally augments `Express.Request.user` as `Express.User`. Augmenting
// `Express.User` itself — rather than redeclaring `Request.user` directly —
// merges cleanly with passport's declaration instead of conflicting with it.
declare global {
  namespace Express {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- merges JwtPayload's fields onto Express.User
    interface User extends JwtPayload {}
  }
}

export {};
