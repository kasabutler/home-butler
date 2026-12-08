import { createSql } from '@/lib/db'
import type { Notifier } from '@/lib/notify'
import { migrate } from '../scripts/migrate'

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:5432/home_butler_test'

export async function freshDb() {
  const admin = createSql(TEST_DB, { max: 1 })
  await admin.unsafe('drop schema public cascade; create schema public;')
  await admin.end()
  await migrate(TEST_DB)
  return createSql(TEST_DB, { max: 4 })
}

export type Sent = { kind: 'email' | 'sms'; to: string; subject?: string; text: string }

export function fakeNotifier() {
  const sent: Sent[] = []
  const notifier: Notifier = {
    async email(to, subject, text) {
      sent.push({ kind: 'email', to, subject, text })
    },
    async sms(to, text) {
      sent.push({ kind: 'sms', to, text })
    },
  }
  return { notifier, sent }
}
