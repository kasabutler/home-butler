// Supabase Edge Function: emails and texts a previous owner when a new owner asks to see their home records.
// The app calls it right after add_property returns a request_id.
//
// Deploy: supabase functions deploy notify-release  (or paste this file into Dashboard -> Edge Functions).
// Secrets (Dashboard -> Edge Functions -> Secrets), all optional:
//   RESEND_API_KEY, EMAIL_FROM          send email through resend.com
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM   send texts through Twilio
//   APP_URL                             where the app lives, for the link (default: the GitHub Pages address)
// Without them, the message is written to the function's log instead, and the previous owner still sees the
// request in the app the next time they sign in.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const url = Deno.env.get('SUPABASE_URL')!
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
  const { data: who } = await createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!).auth.getUser(jwt)
  if (!who.user) return reply(401, { error: 'Sign in first' })

  const { request_id } = await req.json().catch(() => ({}))
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: r } = await admin
    .from('release_requests')
    .select('id, status, notified_at, to_user_id, from:profiles!release_requests_from_user_id_fkey(email, phone), property:properties(street, apt, city, state, zip)')
    .eq('id', request_id)
    .maybeSingle()

  // Only the new owner who made the request can trigger it, and only once.
  if (!r || r.to_user_id !== who.user.id) return reply(404, { error: 'Request not found' })
  if (r.status !== 'pending' || r.notified_at) return reply(200, { sent: false })

  const p = r.property as { street: string; apt: string; city: string; state: string; zip: string }
  const from = r.from as { email: string; phone: string }
  const address = `${p.street}${p.apt ? `, ${p.apt}` : ''}, ${p.city}, ${p.state} ${p.zip}`
  const link = Deno.env.get('APP_URL') ?? 'https://kasabutler.github.io/home-butler/'
  const subject = `A new owner joined ${address} on Home Butler`
  const text =
    `A new owner has added ${address} to Home Butler.\n\n` +
    `They can't see the home records from your time there unless you share them. ` +
    `Sign in to choose: ${link}\n\nThe request stays open for 30 days.`
  const sms = `Home Butler: a new owner joined ${address}. Share your home records with them? Sign in at ${link}`

  const resendKey = Deno.env.get('RESEND_API_KEY')
  if (resendKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: Deno.env.get('EMAIL_FROM') ?? 'Home Butler <onboarding@resend.dev>', to: from.email, subject, text }),
    })
    if (!res.ok) console.error('Email failed', res.status, await res.text())
  } else {
    console.log(`[email to ${from.email}] ${subject}\n${text}`)
  }

  const sid = Deno.env.get('TWILIO_ACCOUNT_SID')
  const token = Deno.env.get('TWILIO_AUTH_TOKEN')
  const fromNumber = Deno.env.get('TWILIO_FROM')
  if (sid && token && fromNumber) {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: from.phone, From: fromNumber, Body: sms }),
    })
    if (!res.ok) console.error('Text failed', res.status, await res.text())
  } else {
    console.log(`[text to ${from.phone}] ${sms}`)
  }

  await admin.from('release_requests').update({ notified_at: new Date().toISOString() }).eq('id', request_id)
  return reply(200, { sent: true })
})
