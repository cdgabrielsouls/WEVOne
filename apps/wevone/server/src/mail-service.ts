import nodemailer from 'nodemailer'
import { config } from './config.ts'

export class EmailDeliveryError extends Error {
  constructor(cause: unknown) {
    super('Brevo SMTP could not deliver the message.', { cause })
    this.name = 'EmailDeliveryError'
  }
}

export class EmailConfigurationError extends Error {
  constructor() {
    super('Brevo SMTP is not configured.')
    this.name = 'EmailConfigurationError'
  }
}

export function isBrevoSmtpConfigured() {
  return Boolean(
    config.BREVO_SMTP_USER
    && config.BREVO_SMTP_KEY
    && config.BREVO_FROM_EMAIL,
  )
}

export async function sendVerificationCode(email: string, code: string) {
  if (!isBrevoSmtpConfigured()) {
    throw new EmailConfigurationError()
  }

  const transporter = nodemailer.createTransport({
    host: 'smtp-relay.brevo.com',
    port: 587,
    secure: false,
    auth: {
      user: config.BREVO_SMTP_USER!,
      pass: config.BREVO_SMTP_KEY!,
    },
  })

  try {
    await transporter.sendMail({
      from: `WEVOne <${config.BREVO_FROM_EMAIL!}>`,
      to: email,
      subject: 'Your WEVOne email verification code',
      text: `Your WEVOne verification code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
      html: `<p>Your WEVOne verification code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>This code expires in 10 minutes. If you did not request this, you can ignore this email.</p>`,
    })
  } catch (error) {
    throw new EmailDeliveryError(error)
  } finally {
    transporter.close()
  }
}

export async function sendApplicationDecision(email: string, approved: boolean) {
  if (!isBrevoSmtpConfigured()) {
    throw new EmailConfigurationError()
  }

  const transporter = nodemailer.createTransport({
    host: 'smtp-relay.brevo.com',
    port: 587,
    secure: false,
    auth: {
      user: config.BREVO_SMTP_USER!,
      pass: config.BREVO_SMTP_KEY!,
    },
  })

  try {
    await transporter.sendMail({
      from: `WEVOne <${config.BREVO_FROM_EMAIL!}>`,
      to: email,
      subject: approved ? 'Your WEVOne account is approved' : 'Update on your WEVOne application',
      text: approved
        ? 'Your WEVOne resident account has been approved. You can now sign in using the email and password you registered with.'
        : 'Your WEVOne resident account application was not approved. Please contact the HOA office if you need help.',
    })
  } catch (error) {
    throw new EmailDeliveryError(error)
  } finally {
    transporter.close()
  }
}
