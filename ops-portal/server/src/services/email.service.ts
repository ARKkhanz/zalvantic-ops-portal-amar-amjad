import nodemailer, { Transporter } from 'nodemailer';

export interface SentEmailRecord {
  to: string;
  from: string;
  subject: string;
  text: string;
  html: string;
  sentAt: Date;
}

const inMemoryOutbox: SentEmailRecord[] = [];
let cachedTransporter: Transporter | null = null;

export function getSentEmails(): SentEmailRecord[] {
  return [...inMemoryOutbox];
}

export function clearSentEmails(): void {
  inMemoryOutbox.length = 0;
}

async function getTransporter(): Promise<{ transporter: Transporter; isJsonTestMode: boolean }> {
  const isTestEnv = process.env.NODE_ENV === 'test';
  const hasSmtpConfig = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  const useEthereal = process.env.SMTP_USE_ETHEREAL === 'true';

  if (isTestEnv || (!hasSmtpConfig && !useEthereal)) {
    if (!cachedTransporter) {
      cachedTransporter = nodemailer.createTransport({ jsonTransport: true });
    }
    return { transporter: cachedTransporter, isJsonTestMode: true };
  }

  if (hasSmtpConfig) {
    if (!cachedTransporter) {
      cachedTransporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
    }
    return { transporter: cachedTransporter, isJsonTestMode: false };
  }

  if (!cachedTransporter) {
    const testAccount = await nodemailer.createTestAccount();
    cachedTransporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
  }
  return { transporter: cachedTransporter, isJsonTestMode: false };
}

async function sendMailSafely(options: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<boolean> {
  const from = process.env.SMTP_FROM || 'noreply@zalvantic.local';
  try {
    const { transporter, isJsonTestMode } = await getTransporter();
    const info = await transporter.sendMail({
      from,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });

    if (isJsonTestMode) {
      inMemoryOutbox.push({
        to: options.to,
        from,
        subject: options.subject,
        text: options.text,
        html: options.html,
        sentAt: new Date(),
      });
    } else if (process.env.SMTP_USE_ETHEREAL === 'true') {
      const previewUrl = nodemailer.getTestMessageUrl(info);
      if (previewUrl) {
        console.log(`[EmailService] Ethereal preview URL: ${previewUrl}`);
      }
    }
    return true;
  } catch (error) {
    console.error('[EmailService] Failed to send email:', error);
    return false;
  }
}

export async function sendTaskReleasedEmail(params: {
  to: string;
  internName: string;
  weekNumber: number;
  title: string;
  dueAt: Date;
}): Promise<boolean> {
  const dueStr = new Date(params.dueAt).toUTCString();
  const subject = `[Zalvantic Portal] Week ${params.weekNumber} Task Released: ${params.title}`;
  const text = `Hi ${params.internName},\n\nYour Week ${params.weekNumber} task "${params.title}" is now available.\nDue date: ${dueStr}\n\nPlease log in to the Zalvantic Operations Portal to view the brief and submit your work.\n`;
  const html = `<p>Hi <strong>${params.internName}</strong>,</p><p>Your Week ${params.weekNumber} task <strong>${params.title}</strong> is now available.</p><p><strong>Due date:</strong> ${dueStr}</p><p>Please log in to the Zalvantic Operations Portal to view the brief and submit your work.</p>`;

  return sendMailSafely({ to: params.to, subject, text, html });
}

export async function sendReviewCompletedEmail(params: {
  to: string;
  internName: string;
  weekNumber: number;
  taskTitle: string;
  outcome: string;
  totalScore: number;
  feedback?: string;
}): Promise<boolean> {
  const subject = `[Zalvantic Portal] Review Completed for Week ${params.weekNumber}: ${params.taskTitle}`;
  const text = `Hi ${params.internName},\n\nYour submission for Week ${params.weekNumber} ("${params.taskTitle}") has been reviewed.\nOutcome: ${params.outcome.toUpperCase()}\nScore: ${params.totalScore}/100\nFeedback: ${params.feedback || 'No additional feedback.'}\n`;
  const html = `<p>Hi <strong>${params.internName}</strong>,</p><p>Your submission for Week ${params.weekNumber} (<strong>${params.taskTitle}</strong>) has been reviewed.</p><ul><li><strong>Outcome:</strong> ${params.outcome.toUpperCase()}</li><li><strong>Score:</strong> ${params.totalScore}/100</li><li><strong>Feedback:</strong> ${params.feedback || 'No additional feedback.'}</li></ul>`;

  return sendMailSafely({ to: params.to, subject, text, html });
}

export async function sendCertificateIssuedEmail(params: {
  to: string;
  internName: string;
  domain: string;
  cohortName: string;
  code: string;
  verifyUrl: string;
}): Promise<boolean> {
  const subject = `[Zalvantic Portal] Congratulations! Your ${params.domain} Certificate is Ready`;
  const text = `Hi ${params.internName},\n\nCongratulations on completing all 8 weeks of the ${params.cohortName} (${params.domain}) internship!\n\nCertificate Code: ${params.code}\nVerify online: ${params.verifyUrl}\n`;
  const html = `<p>Hi <strong>${params.internName}</strong>,</p><p>Congratulations on completing all 8 weeks of the <strong>${params.cohortName} (${params.domain})</strong> internship!</p><p><strong>Certificate Code:</strong> <code>${params.code}</code><br/><strong>Verify online:</strong> <a href="${params.verifyUrl}">${params.verifyUrl}</a></p>`;

  return sendMailSafely({ to: params.to, subject, text, html });
}
