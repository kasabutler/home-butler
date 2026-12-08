import postgres from 'postgres'

// Return `date` columns as plain 'YYYY-MM-DD' strings so no time zone shifts them.
const DATE_OID = 1082

export function createSql(url: string, options: { max?: number } = {}) {
  return postgres(url, {
    max: options.max ?? 10,
    onnotice: () => {},
    types: {
      date: { to: DATE_OID, from: [DATE_OID], serialize: (x: string) => x, parse: (x: string) => x },
    },
  })
}

/** A connection pool, as made by createSql. */
export type Sql = ReturnType<typeof createSql>

const globalForDb = globalThis as unknown as { homeButlerSql?: ReturnType<typeof createSql> }

/** Shared pool for the app. Reused across hot reloads in development. */
export function db() {
  if (!globalForDb.homeButlerSql) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL is not set')
    globalForDb.homeButlerSql = createSql(url)
  }
  return globalForDb.homeButlerSql
}

/** Today's date in UTC as YYYY-MM-DD. */
export function today(now = new Date()) {
  return now.toISOString().slice(0, 10)
}
