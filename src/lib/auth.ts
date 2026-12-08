import type { Sql } from './db'
import type { Notifier } from './notify'
import { hashPin, hashToken, newPin, newToken, sameHash } from './secrets'

export const PIN_TTL_MINUTES = 10
export const PIN_MAX_ATTEMPTS = 5
export const PIN_RESEND_SECONDS = 60
export const SESSION_DAYS = 30

export type User = { id: string; email: string; name: string; phone: string }
export type Session = { id: string; email: string; userId: string | null }

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase()
}

export type RequestPinResult = { ok: true } | { ok: false; error: 'too_soon' }

/** Emails a fresh 6-digit PIN. Older unused PINs for the address stop working. */
export async function requestPin(sql: Sql, notifier: Notifier, rawEmail: string): Promise<RequestPinResult> {
  const email = normalizeEmail(rawEmail)
  const [recent] = await sql`
    select 1 from login_pins
    where email = ${email} and created_at > now() - make_interval(secs => ${PIN_RESEND_SECONDS})`
  if (recent) return { ok: false, error: 'too_soon' }

  const pin = newPin()
  await sql.begin(async (tx) => {
    await tx`update login_pins set used_at = now() where email = ${email} and used_at is null`
    await tx`
      insert into login_pins (email, pin_hash, expires_at)
      values (${email}, ${hashPin(email, pin)}, now() + make_interval(mins => ${PIN_TTL_MINUTES}))`
  })
  await notifier.email(
    email,
    `Your Home Butler sign-in code: ${pin}`,
    `Your Home Butler sign-in code is ${pin}. It expires in ${PIN_TTL_MINUTES} minutes.\n\nIf you did not ask for it, you can ignore this email.`,
  )
  return { ok: true }
}

export type VerifyPinResult =
  | { ok: true; token: string; isNewUser: boolean }
  | { ok: false; error: 'invalid' | 'expired' | 'locked' }

/** Checks a PIN and, if right, starts a session. New people get a session with no user yet. */
export async function verifyPin(sql: Sql, rawEmail: string, pin: string): Promise<VerifyPinResult> {
  const email = normalizeEmail(rawEmail)
  return sql.begin(async (tx) => {
    const [row] = await tx<{ id: string; pin_hash: string; attempts: number; expired: boolean }[]>`
      select id, pin_hash, attempts, expires_at < now() as expired
      from login_pins
      where email = ${email} and used_at is null
      order by created_at desc limit 1
      for update`
    if (!row) return { ok: false, error: 'expired' } as const
    if (row.expired) return { ok: false, error: 'expired' } as const
    if (row.attempts >= PIN_MAX_ATTEMPTS) return { ok: false, error: 'locked' } as const

    if (!sameHash(row.pin_hash, hashPin(email, pin.trim()))) {
      await tx`update login_pins set attempts = attempts + 1 where id = ${row.id}`
      return { ok: false, error: row.attempts + 1 >= PIN_MAX_ATTEMPTS ? 'locked' : 'invalid' } as const
    }

    await tx`update login_pins set used_at = now() where id = ${row.id}`
    const [user] = await tx<{ id: string }[]>`select id from users where email = ${email}`
    const token = newToken()
    await tx`
      insert into sessions (token_hash, email, user_id, expires_at)
      values (${hashToken(token)}, ${email}, ${user?.id ?? null}, now() + make_interval(days => ${SESSION_DAYS}))`
    return { ok: true, token, isNewUser: !user } as const
  })
}

export async function getSession(sql: Sql, token: string | undefined): Promise<Session | null> {
  if (!token) return null
  const [s] = await sql<{ id: string; email: string; user_id: string | null }[]>`
    select id, email, user_id from sessions
    where token_hash = ${hashToken(token)} and expires_at > now()`
  return s ? { id: s.id, email: s.email, userId: s.user_id } : null
}

export async function getUser(sql: Sql, userId: string): Promise<User | null> {
  const [u] = await sql<User[]>`select id, email, name, phone from users where id = ${userId}`
  return u ?? null
}

/** Creates the account for a session that verified its email but has no user yet. */
export async function completeSignup(sql: Sql, session: Session, name: string, phone: string): Promise<User> {
  return sql.begin(async (tx) => {
    const [user] = await tx<User[]>`
      insert into users (email, name, phone) values (${session.email}, ${name.trim()}, ${phone.trim()})
      on conflict (email) do update set email = excluded.email
      returning id, email, name, phone`
    await tx`update sessions set user_id = ${user.id} where id = ${session.id}`
    return user
  })
}

export async function endSession(sql: Sql, token: string) {
  await sql`delete from sessions where token_hash = ${hashToken(token)}`
}
