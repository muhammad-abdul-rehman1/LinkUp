import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

// Any SMTP provider works (Brevo, Gmail app password, Mailgun, SES, …).
const transporter = env.SMTP_CONFIGURED
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465, // 465 = implicit TLS; 587 upgrades with STARTTLS
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    })
  : null;

/** "smtp" when real emails are sent, "console" when codes are only logged (development). */
export const emailDelivery: 'smtp' | 'console' = transporter ? 'smtp' : 'console';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

export async function sendVerificationEmail({ to, name, code }: { to: string; name: string; code: string }): Promise<void> {
  if (!transporter) {
    console.log(`\n📧 [dev] No SMTP configured. Verification code for ${to}: ${code}\n`);
    return;
  }

  const app = env.APP_NAME;
  const subject = `${code} is your ${app} verification code`;
  const text = [
    `Hi ${name},`,
    '',
    `Your ${app} verification code is: ${code}`,
    '',
    'It expires in 15 minutes. If you did not sign up, you can ignore this email.',
  ].join('\n');
  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111b21">
      <h2 style="margin:0 0 16px;color:#00a884">${app}</h2>
      <p>Hi ${escapeHtml(name)},</p>
      <p>Use this code to verify your email address:</p>
      <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:24px 0;padding:16px;background:#f0f2f5;border-radius:12px;text-align:center">${code}</p>
      <p style="color:#667781;font-size:14px">It expires in 15 minutes. If you didn't sign up for ${app}, you can ignore this email.</p>
    </div>`;

  await transporter.sendMail({ from: env.EMAIL_FROM, to, subject, text, html });
}
