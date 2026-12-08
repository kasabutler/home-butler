import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

function authSecret() {
  const s = process.env.AUTH_SECRET
  if (s) return s
  if (process.env.NODE_ENV === 'production') throw new Error('AUTH_SECRET is not set')
  return 'dev-only-secret'
}

export function newPin() {
  return randomInt(0, 1_000_000).toString().padStart(6, '0')
}

export function hashPin(email: string, pin: string) {
  return createHmac('sha256', authSecret()).update(`${email}:${pin}`).digest('hex')
}

export function sameHash(a: string, b: string) {
  const x = Buffer.from(a, 'hex')
  const y = Buffer.from(b, 'hex')
  return x.length === y.length && timingSafeEqual(x, y)
}

export function newToken() {
  return randomBytes(32).toString('base64url')
}

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}
