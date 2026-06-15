import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

const smtpHost = process.env.SMTP_HOST;
const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10);
const smtpUser = process.env.SMTP_USER;
const smtpPass = process.env.SMTP_PASS;
const fromAddress = process.env.SMTP_FROM || 'no-reply@mosofty.local';

let transporter = null;
let usingTestAccount = false;
async function initTransporter() {
  if (transporter) return transporter;

  if (smtpHost && smtpUser && smtpPass) {
    transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass
      }
    });
    return transporter;
  }

  // Fallback: create an Ethereal test account for development/testing
  try {
    const testAccount = await nodemailer.createTestAccount();
    transporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass
      }
    });
    usingTestAccount = true;
    console.log('Email service: using Ethereal test account for sending emails. Preview URLs will be logged.');
    return transporter;
  } catch (err) {
    console.warn('Email service not configured and failed to create test account. Email sending will be skipped.', err);
    transporter = null;
    return null;
  }
}

export async function sendInvitationEmail(to, subject, html) {
  const tx = await initTransporter();
  if (!tx) {
    console.log(`[Email] Skipping send to ${to} (no transporter available)`);
    return;
  }

  try {
    const info = await tx.sendMail({
      from: fromAddress,
      to,
      subject,
      html
    });
    console.log('[Email] Sent invitation:', info.messageId);
    if (usingTestAccount) {
      try {
        const preview = nodemailer.getTestMessageUrl(info);
        if (preview) console.log('[Email] Preview URL:', preview);
      } catch (e) {
        // ignore preview errors
      }
    }
  } catch (err) {
    console.error('[Email] Failed to send invitation email:', err);
  }
}
