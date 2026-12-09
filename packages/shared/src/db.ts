import postgres from 'postgres';
import { isServerless, optional, required } from './env.js';
import { createRemoteDb } from './db-remote.js';

export type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;
/** Either the pool or a transaction - use for helpers that may run inside sql.begin(). */
export type Db = Sql | Tx;

/**
 * Returns the database handle for a service.
 *
 * `DB_MODE=remote` (default for the multi-process deployment): a postgres.js-compatible
 * client that sends every statement to the central DB service, which owns the only
 * connection(s) to Supabase. Reads outside transactions are served from the service's
 * Redis cache when possible. Call sites are unchanged: tagged templates, fragments,
 * `sql(obj)` helpers, `sql.json`, `sql.array` and `sql.begin` all work.
 *
 * `DB_MODE=direct` (default in serverless mode, see `isServerless()`): a real pool.
 * All schemas share ONE pool per connection string, so a serverless instance that hosts
 * every service still opens at most `DB_POOL_MAX` connections. On Vercel point
 * `DATABASE_URL` at Supabase's *transaction* pooler (port 6543).
 *
 * Always schema-qualify table names (e.g. `jobs.jobs`) - caching, invalidation
 * and the DB service's schema guard rely on it.
 */
export function createDb(schema: string): Sql {
  if (dbMode() === 'direct') {
    const url = optional(`${schema.toUpperCase()}_DATABASE_URL`) || required('DATABASE_URL');
    let pool = directPools.get(url);
    if (!pool) {
      pool = createDirectDb(url, Number(optional('DB_POOL_MAX', isServerless() ? '1' : '2')), {
        // Serverless instances are frozen between requests: release idle connections quickly.
        idleTimeoutSec: isServerless() ? 5 : undefined,
      });
      directPools.set(url, pool);
    }
    return pool;
  }
  return createRemoteDb(schema);
}

const directPools = new Map<string, Sql>();

export function dbMode(): 'remote' | 'direct' {
  return optional('DB_MODE', isServerless() ? 'direct' : 'remote') === 'direct' ? 'direct' : 'remote';
}

/**
 * A real connection pool. Used by the central DB service (and DB_MODE=direct).
 * - Column names are converted snake_case <-> camelCase automatically.
 * - numeric/bigint are parsed to JS numbers, `date` columns stay 'YYYY-MM-DD' strings.
 */
export function createDirectDb(url: string, max: number, opts: { idleTimeoutSec?: number } = {}): Sql {
  return postgres(url, {
    max,
    idle_timeout: opts.idleTimeoutSec ?? 30,
    connect_timeout: 15,
    max_lifetime: 60 * 30,
    prepare: false, // compatible with Supabase poolers (transaction & session mode)
    transform: postgres.camel,
    onnotice: () => {},
    types: {
      numeric: {
        to: 1700,
        from: [1700],
        serialize: (x: unknown) => String(x),
        parse: (x: string) => Number(x),
      },
      bigint: {
        to: 20,
        from: [20],
        serialize: (x: unknown) => String(x),
        parse: (x: string) => Number(x),
      },
      date: {
        to: 1082,
        from: [1082],
        serialize: (x: unknown) => (x instanceof Date ? x.toISOString().slice(0, 10) : String(x)),
        parse: (x: string) => x,
      },
    },
  }) as unknown as Sql;
}

/** Removes keys whose value is `undefined` so `sql(obj)` only updates provided columns. */
export function defined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = v;
  return out as Partial<T>;
}
