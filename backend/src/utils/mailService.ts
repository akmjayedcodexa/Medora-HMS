import nodemailer, { Transporter } from 'nodemailer';
import { getSmtpSettings } from '../config/env';
import { logger } from './logger';
import { sanitizeErrorForLog } from './logSanitizer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

interface MailTransport {
  sendMail(message: MailMessage): Promise<unknown>;
}

let testTransport: MailTransport | null = null;
const pendingBackgroundDeliveries = new Set<Promise<void>>();

/** Test hook: inject a deterministic transport without contacting a real SMTP server. */
export function setMailTransportForTests(transport: MailTransport | null): void {
  testTransport = transport;
}

/** Register a fire-and-forget mail delivery so tests can await it before assertions. */
export function trackBackgroundDelivery(delivery: Promise<unknown>): void {
  const guarded: Promise<void> = Promise.resolve(delivery)
    .then(() => undefined)
    .catch((error) => {
      logger.warn('mail.background_delivery_failed', { error: sanitizeErrorForLog(error) });
    });
  pendingBackgroundDeliveries.add(guarded);
  void guarded.finally(() => pendingBackgroundDeliveries.delete(guarded));
}

/** Wait for all queued background email deliveries (used only by tests). */
export async function waitForPendingMailDeliveries(): Promise<void> {
  while (pendingBackgroundDeliveries.size > 0) {
    await Promise.allSettled([...pendingBackgroundDeliveries]);
  }
}

function getTransport(): MailTransport {
  if (testTransport) return testTransport;
  const smtp = getSmtpSettings();
  if (!smtp.configured) {
    throw new Error('SMTP is not configured');
  }
  const transporter: Transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    requireTLS: !smtp.secure,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return {
    async sendMail(message: MailMessage) {
      return transporter.sendMail({
        from: smtp.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    },
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendPasswordResetEmail(to: string, fullName: string, resetUrl: string, expiresMinutes: number): Promise<void> {
  const smtp = getSmtpSettings();
  if (!smtp.configured) throw new Error('SMTP is not configured');
  const safeName = escapeHtml(fullName);
  const safeUrl = escapeHtml(resetUrl);
  const message: MailMessage = {
    to,
    subject: 'Medora HMS password reset request',
    text: `Hello ${fullName},\n\nA password reset was requested for your Medora HMS account. Open the link below within ${expiresMinutes} minutes. The link can be used once.\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email; your password will not change.\n`,
    html: `<p>Hello ${safeName},</p><p>A password reset was requested for your Medora HMS account. Open the link below within ${expiresMinutes} minutes. The link can be used once.</p><p><a href="${safeUrl}">Reset your password</a></p><p>If you did not request this, you can ignore this email; your password will not change.</p>`,
  };
  try {
    await getTransport().sendMail(message);
  } catch (error) {
    logger.error('mail.password_reset_failed', { error: sanitizeErrorForLog(error) });
    throw error;
  }
}

export async function sendEmailChangeVerificationEmail(
  to: string,
  fullName: string,
  confirmUrl: string,
  expiresMinutes: number,
): Promise<void> {
  const smtp = getSmtpSettings();
  if (!smtp.configured) throw new Error('SMTP is not configured');
  const safeName = escapeHtml(fullName);
  const safeUrl = escapeHtml(confirmUrl);
  const message: MailMessage = {
    to,
    subject: 'Confirm your new Medora HMS email address',
    text: `Hello ${fullName},\n\nA request was made to use this email address for your Medora HMS account. Open the link below within ${expiresMinutes} minutes to confirm. The link can be used once.\n\n${confirmUrl}\n\nIf you did not request this change, you can ignore this email; your current email remains active.\n`,
    html: `<p>Hello ${safeName},</p><p>A request was made to use this email address for your Medora HMS account. Open the link below within ${expiresMinutes} minutes to confirm. The link can be used once.</p><p><a href="${safeUrl}">Confirm email address</a></p><p>If you did not request this change, you can ignore this email; your current email remains active.</p>`,
  };
  try {
    await getTransport().sendMail(message);
  } catch (error) {
    logger.error('mail.email_change_verification_failed', { error: sanitizeErrorForLog(error) });
    throw error;
  }
}

export async function sendEmailChangedNotification(oldEmail: string, fullName: string, newEmail: string): Promise<void> {
  const smtp = getSmtpSettings();
  if (!smtp.configured) return;
  const message: MailMessage = {
    to: oldEmail,
    subject: 'Your Medora HMS email address was changed',
    text: `Hello ${fullName},\n\nYour Medora HMS sign-in email address was changed to ${newEmail}. All previous sessions were signed out and pending password-reset links were invalidated.\n\nIf you did not authorize this change, contact a system administrator immediately.\n`,
    html: `<p>Hello ${escapeHtml(fullName)},</p><p>Your Medora HMS sign-in email address was changed to <strong>${escapeHtml(newEmail)}</strong>. All previous sessions were signed out and pending password-reset links were invalidated.</p><p>If you did not authorize this change, contact a system administrator immediately.</p>`,
  };
  try {
    await getTransport().sendMail(message);
  } catch (error) {
    logger.warn('mail.email_changed_notification_failed', { error: sanitizeErrorForLog(error) });
    throw error;
  }
}
