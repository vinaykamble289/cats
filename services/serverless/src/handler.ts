/**
 * Serverless entry point (Vercel).
 *
 * The whole backend runs as ONE function: this handler does the gateway's job
 * (CORS, Supabase JWT auth, header hardening, routing) and dispatches each request
 * in-process to the Fastify app of the owning service. Service-to-service calls
 * (`callService`) are also dispatched in-process via `app.inject()`, so nothing
 * talks HTTP internally and no service needs its own URL or port.
 *
 *   /api/public/<prefix>/*  -> <service> /public/<prefix>/*   (candidate portal, token based)
 *   /api/<prefix>/*         -> <service> /<prefix>/*          (HR app, Supabase JWT)
 *   /api/system/health      -> health of every service + the database
 *   /api/cron/<job>|all     -> periodic jobs, triggered by Vercel Cron
 *
 * The database is reached directly (DB_MODE=direct, one shared pool per instance);
 * the central DB service and Redis are not used in this mode.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { pino } from 'pino';
import {
  AppError,
  buildService,
  createDb,
  env,
  INTERNAL_KEY_HEADER,
  optional,
  registerLocalService,
  runInBackground,
  USER_HEADERS,
  type ServiceJob,
  type ServiceName,
  type ServiceOptions,
} from '@hireflow/shared';
import { authenticate, invalidateUserCache } from '../../gateway/src/auth.js';
import { PRIVATE_ROUTES, PUBLIC_ROUTES, SERVICES } from '../../gateway/src/routes.js';
import { service as identity } from '../../identity/src/app.js';
import { service as jobs } from '../../jobs/src/app.js';
import { service as talent } from '../../talent/src/app.js';
import { service as assessment } from '../../assessment/src/app.js';
import { service as interview } from '../../interview/src/app.js';
import { service as offer } from '../../offer/src/app.js';
import { service as onboarding } from '../../onboarding/src/app.js';
import { service as ai } from '../../ai/src/app.js';
import { service as notification } from '../../notification/src/app.js';

const DEFINITIONS: ServiceOptions[] = [identity, jobs, talent, assessment, interview, offer, onboarding, ai, notification];
const JOBS = new Map<string, ServiceJob>(DEFINITIONS.flatMap((d) => d.jobs ?? []).map((j) => [j.name, j]));

const log = pino({ level: env.logLevel, base: { service: 'gateway' } });

// ---------------------------------------------------------------------------
// Jobs piggybacked on traffic. Vercel Hobby only allows daily crons, so every
// instance also runs jobs that are due (at most once per interval, minimum 1 min)
// in the background, after it has answered an API request. Jobs are idempotent
// and use row locks, so overlapping runs across instances are safe.
// Disable with BACKGROUND_JOBS_ON_TRAFFIC=false (e.g. when an external scheduler
// calls /api/cron/all every few minutes).
// ---------------------------------------------------------------------------
const lastJobRun = new Map<string, number>();
const runningJobs = new Set<string>();

function runDueJobs(): void {
  if (optional('BACKGROUND_JOBS_ON_TRAFFIC', 'true') === 'false') return;
  const now = Date.now();
  for (const job of JOBS.values()) {
    if (runningJobs.has(job.name)) continue;
    if (now - (lastJobRun.get(job.name) ?? 0) < Math.max(job.intervalMs, 60_000)) continue;
    lastJobRun.set(job.name, now);
    runningJobs.add(job.name);
    const jobLog = log.child({ job: job.name });
    runInBackground(
      `Job ${job.name}`,
      () => job.run(jobLog, AbortSignal.timeout(60_000)).finally(() => runningJobs.delete(job.name)),
      jobLog,
    );
  }
}

// ---------------------------------------------------------------------------
// Service instances (built once per function instance, reused across requests)
// ---------------------------------------------------------------------------
let ready: Promise<Map<ServiceName, FastifyInstance>> | undefined;

function services(): Promise<Map<ServiceName, FastifyInstance>> {
  ready ??= (async () => {
    const apps = new Map<ServiceName, FastifyInstance>();
    await Promise.all(
      DEFINITIONS.map(async (def) => {
        const app = await buildService(def);
        await app.ready();
        apps.set(def.name as ServiceName, app);
        registerLocalService(def.name as ServiceName, app);
      }),
    );
    return apps;
  })().catch((err) => {
    ready = undefined; // retry on the next request
    throw err;
  });
  return ready;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

function sendError(res: ServerResponse, err: unknown): void {
  if (err instanceof AppError) {
    return sendJson(res, err.statusCode, { error: { code: err.code, message: err.message, details: err.details } });
  }
  log.error({ err }, 'Unhandled gateway error');
  sendJson(res, 500, { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * The request URL as the browser sent it. Vercel routes `/api/*` to this function as
 * `/api?__path=/*&<original query>` (see scripts/build-vercel.mjs); restore the original.
 */
function requestUrl(req: IncomingMessage): URL {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.searchParams.has('__path')) {
    const original = url.searchParams.get('__path') ?? '';
    url.searchParams.delete('__path');
    url.pathname = `/api${original.startsWith('/') ? original : `/${original}`}`.replace(/\/$/, '') || '/api';
  }
  return url;
}

/** Matches `/x` and `/x/...` (not `/xy`), like the gateway's proxy prefixes. */
function matchPrefix<T>(routes: [string, T][], path: string): [string, T] | undefined {
  return routes.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
}

function removeSpoofableHeaders(req: IncomingMessage): void {
  delete req.headers[INTERNAL_KEY_HEADER];
  for (const h of Object.values(USER_HEADERS)) delete req.headers[h];
  delete req.headers.authorization;
}

/** Hands the (rewritten) request to a service's Fastify router and waits for the response. */
function dispatch(app: FastifyInstance, req: IncomingMessage, res: ServerResponse): Promise<void> {
  return new Promise((resolve) => {
    res.once('finish', resolve);
    res.once('close', resolve);
    app.routing(req, res);
  });
}

// ---------------------------------------------------------------------------
// CORS. The web app is served from the same Vercel deployment (same origin), so
// this only matters when the frontend is hosted elsewhere.
// ---------------------------------------------------------------------------
const allowedOrigins = new Set(
  [
    ...optional('CORS_ORIGINS', env.appUrl).split(','),
    optional('VERCEL_URL') && `https://${optional('VERCEL_URL')}`,
    optional('VERCEL_BRANCH_URL') && `https://${optional('VERCEL_BRANCH_URL')}`,
    optional('VERCEL_PROJECT_PRODUCTION_URL') && `https://${optional('VERCEL_PROJECT_PRODUCTION_URL')}`,
  ]
    .map((s) => (s || '').trim().replace(/\/$/, ''))
    .filter(Boolean),
);

/** Returns true when the request was a preflight and has been answered. */
function handleCors(req: IncomingMessage, res: ServerResponse): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  if (!allowedOrigins.has('*') && !allowedOrigins.has(origin)) return false;
  res.setHeader('access-control-allow-origin', origin);
  res.setHeader('access-control-allow-credentials', 'true');
  res.setHeader('vary', 'Origin');
  if (req.method !== 'OPTIONS') return false;
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('access-control-allow-headers', req.headers['access-control-request-headers'] ?? 'authorization, content-type');
  res.setHeader('access-control-max-age', '86400');
  res.statusCode = 204;
  res.end();
  return true;
}

// ---------------------------------------------------------------------------
// Built-in routes
// ---------------------------------------------------------------------------
async function systemHealth(apps: Map<ServiceName, FastifyInstance>) {
  return {
    services: await Promise.all(
      SERVICES.map(async (name) => {
        const started = Date.now();
        try {
          if (name === 'db') {
            await createDb('platform')`select 1`;
            return { name, ok: true, latencyMs: Date.now() - started };
          }
          const app = apps.get(name);
          const r = app ? await app.inject({ method: 'GET', url: '/health' }) : undefined;
          return { name, ok: r?.statusCode === 200, latencyMs: Date.now() - started };
        } catch {
          return { name, ok: false, latencyMs: Date.now() - started };
        }
      }),
    ),
  };
}

/** Vercel Cron calls GET /api/cron/<job> with `Authorization: Bearer $CRON_SECRET`. */
function cronAuthorized(req: IncomingMessage): boolean {
  const secret = optional('CRON_SECRET');
  const auth = req.headers.authorization;
  if (secret && typeof auth === 'string' && safeEqual(auth, `Bearer ${secret}`)) return true;
  const key = req.headers[INTERNAL_KEY_HEADER];
  return typeof key === 'string' && safeEqual(key, env.internalApiKey());
}

async function runCron(name: string, res: ServerResponse): Promise<void> {
  const selected = name === 'all' ? [...JOBS.values()] : JOBS.get(name) ? [JOBS.get(name)!] : [];
  if (!selected.length) return sendJson(res, 404, { error: { code: 'NOT_FOUND', message: `Unknown job ${name}` } });
  // Stop starting new work well before the function's maxDuration.
  const signal = AbortSignal.timeout(Math.max(10, Number(optional('FUNCTION_MAX_DURATION', '300')) - 30) * 1000);
  const results = [];
  for (const job of selected) {
    const started = Date.now();
    const jobLog = log.child({ job: job.name });
    try {
      await job.run(jobLog, signal);
      results.push({ job: job.name, ok: true, ms: Date.now() - started });
    } catch (err) {
      jobLog.error({ err }, 'Job failed');
      results.push({ job: job.name, ok: false, ms: Date.now() - started, error: (err as Error).message });
    }
  }
  sendJson(res, results.every((r) => r.ok) ? 200 : 500, { results });
}

// ---------------------------------------------------------------------------
// Request handler
// ---------------------------------------------------------------------------
async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = requestUrl(req);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (handleCors(req, res)) return;

  if (path === '/api/health' || path === '/health') {
    return sendJson(res, 200, { status: 'ok', service: 'gateway', uptime: Math.round(process.uptime()) });
  }

  const apps = await services();

  if (path === '/api/system/health') return sendJson(res, 200, await systemHealth(apps));

  if (path.startsWith('/api/cron/')) {
    if (!cronAuthorized(req)) return sendJson(res, 401, { error: { code: 'UNAUTHORIZED', message: 'Invalid cron credentials' } });
    return runCron(path.slice('/api/cron/'.length), res);
  }

  // ---------- Public candidate portal API ----------
  if (path.startsWith('/api/public/')) {
    const rest = url.pathname.slice('/api/public'.length);
    const match = matchPrefix(PUBLIC_ROUTES, rest);
    if (match) {
      removeSpoofableHeaders(req);
      req.url = `/public${rest}${url.search}`;
      return dispatch(apps.get(match[1])!, req, res);
    }
  }

  // ---------- Authenticated API ----------
  else if (path.startsWith('/api/')) {
    const rest = url.pathname.slice('/api'.length);
    const match = matchPrefix(PRIVATE_ROUTES, rest);
    if (match) {
      if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        return void res.end();
      }
      const user = await authenticate(req.headers.authorization);
      removeSpoofableHeaders(req);
      req.headers[INTERNAL_KEY_HEADER] = env.internalApiKey();
      req.headers[USER_HEADERS.id] = user.id;
      req.headers[USER_HEADERS.email] = user.email;
      req.headers[USER_HEADERS.role] = user.role;
      req.headers[USER_HEADERS.name] = encodeURIComponent(user.name);
      req.url = `${rest}${url.search}`;
      await dispatch(apps.get(match[1])!, req, res);
      // Role changes must be visible immediately
      if (rest.startsWith('/users') && req.method !== 'GET' && res.statusCode < 300) invalidateUserCache();
      return;
    }
  }

  sendJson(res, 404, { error: { code: 'NOT_FOUND', message: `Route ${req.method} ${url.pathname} not found` } });
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  // Only real API traffic (not cron, health checks or preflights) triggers background jobs.
  const triggersJobs = req.method !== 'OPTIONS' && !/^\/api(\/|\?__path=\/)(cron|health|system)/.test(req.url ?? '');
  try {
    await route(req, res);
  } catch (err) {
    if (!res.headersSent) sendError(res, err);
    else res.destroy(err as Error);
  }
  // The response has been sent; catch up on due jobs in the background (kept alive by waitUntil).
  if (triggersJobs && ready) runDueJobs();
}
