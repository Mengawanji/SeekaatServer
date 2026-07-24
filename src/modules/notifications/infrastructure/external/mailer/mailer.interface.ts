export const MAILER_SERVICE = Symbol('MAILER_SERVICE');

export interface SendMailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Mockable transactional-email boundary — module-checklist.md's "external
 * clients isolated, mockable via interface." A separate copy of `auth`'s
 * identically-shaped interface, not a shared import: `notifications` has
 * zero module dependencies (dependency-graph.md) and must not import
 * `auth`.
 */
export interface IMailerService {
  sendMail(input: SendMailInput): Promise<void>;
}
