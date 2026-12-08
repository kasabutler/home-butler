// Applies db/migrations/*.sql in order, once each. Usage: npm run db:migrate
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import postgres from 'postgres'

export async function migrate(url: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`
    const done = new Set((await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name))
    const dir = join(process.cwd(), 'db', 'migrations')
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(file)) continue
      await sql.begin(async (tx) => {
        await tx.unsafe(readFileSync(join(dir, file), 'utf8'))
        await tx`insert into schema_migrations (name) values (${file})`
      })
      console.log(`applied ${file}`)
    }
  } finally {
    await sql.end()
  }
}

if (process.argv[1]?.endsWith('migrate.ts')) {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  migrate(url).catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
