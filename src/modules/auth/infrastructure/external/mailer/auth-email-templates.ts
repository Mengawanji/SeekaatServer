import { SendMailInput } from './mailer.interface';

/** Minimal, dependency-free templates — swap for a real templating engine if auth's email needs grow. */
export function verificationEmail(
  toEmail: string,
  verifyUrl: string,
): SendMailInput {
  return {
    to: toEmail,
    subject: 'Verify your SEEKAAT email address',
    text: `Welcome to SEEKAAT! Verify your email by visiting: ${verifyUrl}\n\nThis link expires in 24 hours.`,
    html: `<p>Welcome to SEEKAAT!</p><p>Verify your email by clicking the link below:</p><p><a href="${verifyUrl}">${verifyUrl}</a></p><p>This link expires in 24 hours.</p>`,
  };
}

export function passwordResetEmail(
  toEmail: string,
  resetUrl: string,
): SendMailInput {
  return {
    to: toEmail,
    subject: 'Reset your SEEKAAT password',
    text: `We received a request to reset your password. Visit: ${resetUrl}\n\nThis link expires in 1 hour. If you did not request this, you can safely ignore this email.`,
    html: `<p>We received a request to reset your password.</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>This link expires in 1 hour. If you did not request this, you can safely ignore this email.</p>`,
  };
}
