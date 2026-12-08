import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getSession, getUser, SESSION_DAYS } from './auth'
import { db } from './db'

export const SESSION_COOKIE = 'hb_session'

export async function setSessionCookie(token: string) {
  ;(await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  })
}

export async function currentSession() {
  return getSession(db(), (await cookies()).get(SESSION_COOKIE)?.value)
}

/** The signed-in user. Sends people to login, or to signup if they have not finished it. */
export async function requireUser() {
  const session = await currentSession()
  if (!session) redirect('/login')
  if (!session.userId) redirect('/signup')
  const user = await getUser(db(), session.userId)
  if (!user) redirect('/login')
  return user
}
