// Runs supabase/setup.sql against a plain local Postgres with a small stand-in for Supabase's auth schema,
// so the rules can be tested without a Supabase project.
import { readFileSync } from 'node:fs'
import postgres from 'postgres'

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:5432/home_butler_test'
const SETUP = readFileSync(new URL('../supabase/setup.sql', import.meta.url), 'utf8')

const AUTH_STANDIN = `
  do $$ begin
    if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  end $$;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  -- Like Supabase: new tables and functions in public are open to the app's roles unless setup.sql says otherwise.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`

export async function freshDb() {
  const sql = postgres(TEST_DB, {
    max: 1,
    onnotice: () => {},
    types: { date: { to: 1082, from: [1082], serialize: (x) => x, parse: (x) => x } },
  })
  await sql.unsafe('drop schema if exists auth cascade; drop schema public cascade; create schema public;')
  await sql.unsafe(AUTH_STANDIN)
  await sql.unsafe(SETUP)
  return sql
}

/** Creates a signed-up person (auth user + profile). */
export async function person(sql, name, { profile = true } = {}) {
  const email = `${name.toLowerCase()}@example.com`
  const [u] = await sql`insert into auth.users (email) values (${email}) returning id`
  if (profile) await sql`insert into profiles (id, email, name, phone) values (${u.id}, ${email}, ${name}, '+15550000000')`
  return u.id
}

/**
 * Calls a database function the way the app does: as the "authenticated" role, signed in as userId
 * (null = signed in nowhere, as "anon").
 */
export async function as(sql, userId, fn) {
  return sql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claim.sub', ${userId ?? ''}, true)`
    await tx.unsafe(`set local role ${userId ? 'authenticated' : 'anon'}`)
    return fn(tx)
  })
}
