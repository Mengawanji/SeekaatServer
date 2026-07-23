/**
 * Shared across `auth` (register/reset-password) and `users`
 * (change-password) — lives here, not in either module's dto/, because
 * `dependency-graph.md` has no import edge between the two modules in
 * either direction and this policy must not drift between them.
 */
export const PASSWORD_POLICY = /^(?=.*[A-Za-z])(?=.*\d).+$/;
export const PASSWORD_POLICY_MESSAGE =
  'password must contain at least one letter and one number';
