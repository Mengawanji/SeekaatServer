/** api-spec.md: `422 if outside 7-day window from Purchase.createdAt`. */
export const REFUND_WINDOW_DAYS = 7;
export const REFUND_WINDOW_MS = REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000;
