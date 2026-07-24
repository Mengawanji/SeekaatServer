import { SendMailInput } from './mailer.interface';

/**
 * `title`/`body` (built by each `application/events/*.consumer.ts`) can
 * embed free-text user input — an instructor's rejection reason, a refund
 * reason, an instructor's escalation answer — so it must be HTML-escaped
 * before interpolation into `html`, unlike `auth`'s templates (which only
 * ever interpolate a server-generated URL).
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Minimal, dependency-free template — matches `auth`'s `auth-email-templates.ts` in spirit, swap for a real templating engine if this module's email needs grow. */
export function notificationEmail(
  toEmail: string,
  title: string,
  body: string,
): SendMailInput {
  return {
    to: toEmail,
    subject: title,
    text: body,
    html: `<p>${escapeHtml(body)}</p>`,
  };
}
