/** architecture.md §6.4/§6.6: `expiresAt: now + 7 days`. */
export const ESCALATION_EXPIRY_DAYS = 7;
export const ESCALATION_EXPIRY_MS =
  ESCALATION_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
