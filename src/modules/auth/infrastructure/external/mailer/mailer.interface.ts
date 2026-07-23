export const MAILER_SERVICE = Symbol('MAILER_SERVICE');

export interface SendMailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Mockable transactional-email boundary — module-checklist.md's "external clients isolated, mockable via interface." */
export interface IMailerService {
  sendMail(input: SendMailInput): Promise<void>;
}
