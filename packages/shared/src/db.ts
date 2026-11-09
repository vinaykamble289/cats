import postgres from 'postgres';
import { optional, required } from './env.js';

export type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;
/** Either the pool or a transaction - use for helpers that may run inside sql.begin(). */
export type Db = Sql | Tx;

/**
 * Creates a connection pool for a service.
 * - Uses `<SCHEMA>_DATABASE_URL` when present (strict per-service DB role), else DATABASE_URL.
 * - Column names are converted snake_case <-> camelCase automatically.
 * - numeric/bigint are parsed to JS numbers, `date` columns stay 'YYYY-MM-DD' strings.
 * Always schema-qualify table names (e.g. `jobs.jobs`) - do not rely on search_path.
 */
export function createDb(schema: string): Sql {
  const url = optional(`${schema.toUpperCase()}_DATABASE_URL`) || required('DATABASE_URL');
  return postgres(url, {
    max: Number(optional('DB_POOL_MAX', '5')),
    idle_timeout: 30,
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
