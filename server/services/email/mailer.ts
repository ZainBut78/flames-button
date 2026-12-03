import 'server-only'
import nodemailer, { type Transporter } from 'nodemailer'
import { env } from '@/server/lib/env'
import type { Rendered } from './templates'

const g = globalThis as unknown as { __fbMailer?: Transporter | null }

function transport(): Transporter | null {
  if (g.__fbMailer !== undefined) return g.__fbMailer
  const e = env()
  if (!e.SMTP_HOST) {
    g.__fbMailer = null
    return null
  }
  g.__fbMailer = nodemailer.createTransport({
    host: e.SMTP_HOST,
    port: e.SMTP_PORT,
    secure: e.SMTP_PORT === 465,
    auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASS } : undefined,
    pool: true,
    maxConnections: 3,
  })
  return g.__fbMailer
}

/** Sends one email. Without SMTP configured, prints it to the console (dev). */
export async function sendMail(to: string, message: Rendered): Promise<void> {
  const t = transport()
  if (!t) {
    console.info(`[email:dev] to=${to} subject="${message.subject}"\n${message.text}`)
    return
  }
  await t.sendMail({ from: env().EMAIL_FROM, to, subject: message.subject, html: message.html, text: message.text })
}
