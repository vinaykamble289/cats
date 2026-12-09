import type { FastifyInstance } from 'fastify';
import { env, serviceUrl, type ServiceName } from './env.js';
import { AppError } from './errors.js';
import { INTERNAL_KEY_HEADER, USER_HEADERS } from './service.js';
import type { AuthUser } from './types.js';

export interface CallOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Forward the end user so the callee can attribute actions. */
  user?: AuthUser;
  timeoutMs?: number;
  query?: Record<string, string | number | boolean | undefined | null>;
}

/**
 * Services running in this same process (serverless mode). Calls to them are
 * dispatched in-memory with `app.inject()` instead of over HTTP: same headers,
 * same internal-key check, same error mapping, no network hop.
 */
const localServices = new Map<ServiceName, FastifyInstance>();

export function registerLocalService(name: ServiceName, app: FastifyInstance): void {
  localServices.set(name, app);
}

export function localService(name: ServiceName): FastifyInstance | undefined {
  return localServices.get(name);
}

/**
 * Typed service-to-service HTTP call authenticated with the internal key.
 * GETs are retried once on network failure. Non-2xx responses become AppErrors
 * carrying the callee's status (5xx are reported as 502).
 */
export async function callService<T = unknown>(service: ServiceName, path: string, opts: CallOptions = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  const url = new URL(serviceUrl(service) + path);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));

  const headers: Record<string, string> = { [INTERNAL_KEY_HEADER]: env.internalApiKey(), accept: 'application/json' };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.user) {
    headers[USER_HEADERS.id] = opts.user.id;
    headers[USER_HEADERS.email] = opts.user.email;
    headers[USER_HEADERS.role] = opts.user.role;
    headers[USER_HEADERS.name] = encodeURIComponent(opts.user.name);
  }

  const local = localServices.get(service);
  if (local) {
    const res = await local.inject({
      method,
      url: url.pathname + url.search,
      headers,
      payload: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    return handleResponse<T>(service, res.statusCode, res.body);
  }

  const attempts = method === 'GET' ? 2 : 1;
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
      });
    } catch (err) {
      lastErr = err;
      continue;
    }
    return handleResponse<T>(service, res.status, await res.text());
  }
  throw new AppError(503, `${service} service is unavailable`, 'SERVICE_UNAVAILABLE', String(lastErr));
}

function handleResponse<T>(service: ServiceName, status: number, text: string): T {
  if (status === 204) return undefined as T;
  const data = text ? safeJson(text) : undefined;
  if (status < 200 || status >= 300) {
    const e = (data as { error?: { code?: string; message?: string } } | undefined)?.error;
    throw new AppError(status >= 500 ? 502 : status, e?.message ?? `${service} service error (${status})`, e?.code ?? 'UPSTREAM_ERROR');
  }
  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
