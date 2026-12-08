import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { completeSignup, getSession, requestPin, verifyPin } from '@/lib/auth'
import { fakeNotifier, freshDb } from './helpers'

let sql: Awaited<ReturnType<typeof freshDb>>
beforeAll(async () => {
  sql = await freshDb()
})
afterAll(async () => {
  await sql.end()
})

function pinFrom(text: string) {
  return text.match(/\b(\d{6})\b/)![1]
}

describe('email PIN login', () => {
  it('emails a PIN, and a new person gets a session without a user until signup', async () => {
    const { notifier, sent } = fakeNotifier()
    expect(await requestPin(sql, notifier, '  Ana@Example.com ')).toEqual({ ok: true })
    expect(sent[0].to).toBe('ana@example.com')

    const result = await verifyPin(sql, 'ana@example.com', pinFrom(sent[0].text))
    expect(result.ok && result.isNewUser).toBe(true)
    const session = await getSession(sql, result.ok ? result.token : '')
    expect(session?.userId).toBeNull()

    const user = await completeSignup(sql, session!, 'Ana', '+15555550100')
    expect((await getSession(sql, result.ok ? result.token : ''))?.userId).toBe(user.id)
  })

  it('recognises an existing user on the next login', async () => {
    const { notifier, sent } = fakeNotifier()
    await sql`delete from login_pins`
    await requestPin(sql, notifier, 'ana@example.com')
    const result = await verifyPin(sql, 'ANA@example.com', pinFrom(sent[0].text))
    expect(result.ok && result.isNewUser).toBe(false)
  })

  it('refuses a second PIN within 60 seconds', async () => {
    const { notifier } = fakeNotifier()
    await requestPin(sql, notifier, 'bo@example.com')
    expect(await requestPin(sql, notifier, 'bo@example.com')).toEqual({ ok: false, error: 'too_soon' })
  })

  it('locks the PIN after 5 wrong tries, even if the right one comes next', async () => {
    const { notifier, sent } = fakeNotifier()
    await requestPin(sql, notifier, 'cy@example.com')
    const right = pinFrom(sent[0].text)
    const wrong = right === '000000' ? '111111' : '000000'
    for (let i = 0; i < 4; i++) expect(await verifyPin(sql, 'cy@example.com', wrong)).toEqual({ ok: false, error: 'invalid' })
    expect(await verifyPin(sql, 'cy@example.com', wrong)).toEqual({ ok: false, error: 'locked' })
    expect(await verifyPin(sql, 'cy@example.com', right)).toEqual({ ok: false, error: 'locked' })
  })

  it('rejects an expired PIN and a used PIN', async () => {
    const { notifier, sent } = fakeNotifier()
    await requestPin(sql, notifier, 'di@example.com')
    const pin = pinFrom(sent[0].text)
    expect((await verifyPin(sql, 'di@example.com', pin)).ok).toBe(true)
    expect(await verifyPin(sql, 'di@example.com', pin)).toEqual({ ok: false, error: 'expired' })

    await sql`delete from login_pins`
    await requestPin(sql, notifier, 'di@example.com')
    await sql`update login_pins set expires_at = now() - interval '1 minute'`
    expect(await verifyPin(sql, 'di@example.com', pinFrom(sent[1].text))).toEqual({ ok: false, error: 'expired' })
  })
})
