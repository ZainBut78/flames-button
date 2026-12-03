import type { EmailTemplate } from '@/server/db/schema/system'
import { formatGBP } from '@/server/lib/money'

export type OrderEmailPayload = {
  orderNumber: string
  customerName: string
  fulfilment: 'delivery' | 'collection'
  branchName: string
  totalPence: number
  trackingUrl: string
  items: { name: string; quantity: number; lineTotalPence: number; modifiers: string[] }[]
  estimatedReadyAt?: string | null
  reason?: string | null
  refundedPence?: number | null
}

export type AuthEmailPayload = { name: string; url: string }

export type Rendered = { subject: string; html: string; text: string }

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const londonTime = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

function layout(title: string, bodyHtml: string) {
  return `<!doctype html><html><body style="margin:0;background:#f6f3ef;font-family:Arial,Helvetica,sans-serif;color:#1c1410">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#140b07;color:#ffb81c;padding:20px 24px;font-size:22px;font-weight:bold;letter-spacing:1px">FLAMES BURTON</td></tr>
<tr><td style="padding:24px"><h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>${bodyHtml}</td></tr>
<tr><td style="padding:16px 24px;font-size:12px;color:#7a6d64">You're receiving this because of an order or account at Flames Burton.</td></tr>
</table></td></tr></table></body></html>`
}

const button = (url: string, label: string) =>
  `<p style="margin:24px 0"><a href="${esc(url)}" style="background:#e4002b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:bold">${esc(label)}</a></p>`

function itemsHtml(p: OrderEmailPayload) {
  const rows = p.items
    .map(
      (i) =>
        `<tr><td style="padding:6px 0">${i.quantity} × ${esc(i.name)}${
          i.modifiers.length ? `<br><span style="color:#7a6d64;font-size:13px">${esc(i.modifiers.join(', '))}</span>` : ''
        }</td><td align="right" style="padding:6px 0">${formatGBP(i.lineTotalPence)}</td></tr>`,
    )
    .join('')
  return `<table role="presentation" width="100%" style="border-top:1px solid #eee;border-bottom:1px solid #eee;margin:16px 0">${rows}
<tr><td style="padding:8px 0;font-weight:bold">Total</td><td align="right" style="padding:8px 0;font-weight:bold">${formatGBP(p.totalPence)}</td></tr></table>`
}

function itemsText(p: OrderEmailPayload) {
  return (
    p.items
      .map((i) => `${i.quantity} x ${i.name}${i.modifiers.length ? ` (${i.modifiers.join(', ')})` : ''} — ${formatGBP(i.lineTotalPence)}`)
      .join('\n') + `\nTotal: ${formatGBP(p.totalPence)}`
  )
}

function orderEmail(subject: string, title: string, lead: string, p: OrderEmailPayload, withItems = false): Rendered {
  const html = layout(
    title,
    `<p>Hi ${esc(p.customerName)},</p><p>${esc(lead)}</p><p><strong>Order ${esc(p.orderNumber)}</strong> · ${esc(p.branchName)}</p>${
      withItems ? itemsHtml(p) : ''
    }${button(p.trackingUrl, 'Track your order')}`,
  )
  const text = `Hi ${p.customerName},\n\n${lead}\n\nOrder ${p.orderNumber} · ${p.branchName}\n${withItems ? `\n${itemsText(p)}\n` : ''}\nTrack your order: ${p.trackingUrl}\n`
  return { subject, html, text }
}

export function renderEmail(template: EmailTemplate, payload: Record<string, unknown>): Rendered {
  switch (template) {
    case 'order_confirmation': {
      const p = payload as OrderEmailPayload
      const when = p.estimatedReadyAt ? ` Estimated ${p.fulfilment === 'delivery' ? 'ready to leave' : 'ready for collection'} around ${londonTime(p.estimatedReadyAt)}.` : ''
      return orderEmail(`Order ${p.orderNumber} confirmed`, "Thanks, we've got your order!", `We've received your order.${when}`, p, true)
    }
    case 'order_accepted': {
      const p = payload as OrderEmailPayload
      return orderEmail(`Order ${p.orderNumber} accepted`, 'Your order is in the kitchen', 'The kitchen has accepted your order and is getting started.', p)
    }
    case 'order_ready': {
      const p = payload as OrderEmailPayload
      return orderEmail(`Order ${p.orderNumber} is ready`, 'Your order is ready!', `Your order is ready for collection at ${p.branchName}.`, p)
    }
    case 'order_out_for_delivery': {
      const p = payload as OrderEmailPayload
      return orderEmail(`Order ${p.orderNumber} is on its way`, 'On its way!', 'Your order has left the restaurant and is on its way to you.', p)
    }
    case 'order_cancelled': {
      const p = payload as OrderEmailPayload
      const why = p.reason ? ` Reason: ${p.reason}.` : ''
      return orderEmail(`Order ${p.orderNumber} cancelled`, 'Your order was cancelled', `Sorry, your order has been cancelled.${why} If you paid by card, a full refund is on its way.`, p)
    }
    case 'order_refunded': {
      const p = payload as OrderEmailPayload
      const amount = p.refundedPence ? formatGBP(p.refundedPence) : 'your payment'
      return orderEmail(`Refund for order ${p.orderNumber}`, 'Refund issued', `We've refunded ${amount}. It can take 5–10 working days to appear on your statement.`, p)
    }
    case 'verify_email': {
      const p = payload as AuthEmailPayload
      return {
        subject: 'Confirm your email address',
        html: layout('Confirm your email', `<p>Hi ${esc(p.name)},</p><p>Please confirm your email address to finish setting up your account.</p>${button(p.url, 'Confirm email')}<p style="font-size:13px;color:#7a6d64">If you didn't create an account, you can ignore this email.</p>`),
        text: `Hi ${p.name},\n\nConfirm your email address: ${p.url}\n\nIf you didn't create an account, ignore this email.\n`,
      }
    }
    case 'staff_invite': {
      const p = payload as AuthEmailPayload
      return {
        subject: "You've been invited to the Flames Burton team",
        html: layout('Welcome to the team', `<p>Hi ${esc(p.name)},</p><p>An admin has created a Flames Burton staff account for you. Choose a password to get started. The link expires in 1 hour; ask your admin to resend it if it runs out.</p>${button(p.url, 'Set your password')}`),
        text: `Hi ${p.name},\n\nAn admin has created a Flames Burton staff account for you. Set your password (link expires in 1 hour): ${p.url}\n`,
      }
    }
    case 'reset_password': {
      const p = payload as AuthEmailPayload
      return {
        subject: 'Reset your password',
        html: layout('Reset your password', `<p>Hi ${esc(p.name)},</p><p>Use the button below to choose a new password. The link expires in 1 hour.</p>${button(p.url, 'Reset password')}<p style="font-size:13px;color:#7a6d64">If you didn't ask for this, you can ignore this email — your password won't change.</p>`),
        text: `Hi ${p.name},\n\nReset your password (link expires in 1 hour): ${p.url}\n\nIf you didn't ask for this, ignore this email.\n`,
      }
    }
  }
}
