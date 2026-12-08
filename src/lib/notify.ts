import nodemailer from 'nodemailer'

export type Notifier = {
  email(to: string, subject: string, text: string): Promise<void>
  sms(to: string, text: string): Promise<void>
}

/**
 * Sends email through SMTP_URL and texts through Twilio when they are configured.
 * Without them (local development) messages are printed to the server log.
 */
export function defaultNotifier(): Notifier {
  return {
    async email(to, subject, text) {
      const url = process.env.SMTP_URL
      if (!url) {
        console.log(`[email to ${to}] ${subject}\n${text}`)
        return
      }
      const transport = nodemailer.createTransport(url)
      await transport.sendMail({
        from: process.env.EMAIL_FROM ?? 'Home Butler <no-reply@homebutler.app>',
        to,
        subject,
        text,
      })
    },
    async sms(to, text) {
      const sid = process.env.TWILIO_ACCOUNT_SID
      const auth = process.env.TWILIO_AUTH_TOKEN
      const from = process.env.TWILIO_FROM
      if (!sid || !auth || !from) {
        console.log(`[text to ${to}] ${text}`)
        return
      }
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${auth}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ To: to, From: from, Body: text }),
      })
      if (!res.ok) console.error(`Text to ${to} failed: ${res.status} ${await res.text()}`)
    },
  }
}

export function appUrl(path: string) {
  return `${process.env.APP_URL ?? 'http://localhost:3000'}${path}`
}
