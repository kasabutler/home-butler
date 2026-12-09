import { createClient } from '@supabase/supabase-js'
import CFG from './config.js'

export const configured = !!(CFG.supabaseUrl && CFG.supabaseAnonKey)
export const sb = configured
  ? createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'home-butler-auth' },
    })
  : null

/** Calls a database function from setup.sql. Throws an Error with the database's message. */
export async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args)
  if (error) throw new Error(friendly(error))
  return data
}

export function friendly(error) {
  const m = error?.message ?? String(error)
  if (/fetch|network/i.test(m)) return "Can't reach Home Butler. Check your internet connection and try again."
  if (/could not find the function/i.test(m)) return 'The database is not set up yet. Run supabase/setup.sql in Supabase.'
  return m
}

export function formatAddress(a) {
  return `${a.street}${a.apt ? `, ${a.apt}` : ''}, ${a.city}, ${a.state} ${a.zip}`
}

export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
