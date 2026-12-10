// Builds the whole application for Vercel using the Build Output API (v3):
//
//   .vercel/output/static/              the React app (Vite build)
//   .vercel/output/functions/api.func/  ONE Node.js function: gateway + every service
//   .vercel/output/config.json          routing (/api/* -> function, SPA fallback) + cron jobs
//
// Run by Vercel (see vercel.json) or locally with `npm run build:vercel`.
// Build-time settings (all optional):
//   VERCEL_CRONS          daily (default, works on Hobby) | minute (needs Vercel Pro) | off
//   FUNCTION_MAX_DURATION seconds, default 300
//   FUNCTION_MEMORY       MB, e.g. 1024 (default: project setting)
//   FUNCTION_REGION       e.g. bom1 - put the function next to your Supabase database
import { build } from 'esbuild';
import { nodeFileTrace } from '@vercel/nft';
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(join(root, '.env'))) loadDotenv({ path: join(root, '.env'), quiet: true });

const out = join(root, '.vercel', 'output');
const funcDir = join(out, 'functions', 'api.func');
const log = (msg) => console.log(`\n[build-vercel] ${msg}`);

rmSync(out, { recursive: true, force: true });
mkdirSync(funcDir, { recursive: true });

// ---------------------------------------------------------------------------
// 1. Frontend. The API is served from the same origin (/api), and the browser
//    variables default to their server-side equivalents so they are set once.
// ---------------------------------------------------------------------------
const webEnv = { ...process.env };
webEnv.VITE_API_URL = ''; // the API is part of this deployment: always same origin (/api)
webEnv.VITE_SUPABASE_URL ||= process.env.SUPABASE_URL ?? '';
webEnv.VITE_SUPABASE_ANON_KEY ||= process.env.SUPABASE_ANON_KEY ?? '';
webEnv.VITE_COMPANY_NAME ||= process.env.COMPANY_NAME ?? '';
if (!webEnv.VITE_SUPABASE_URL || !webEnv.VITE_SUPABASE_ANON_KEY) {
  throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY (or VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) must be set at build time');
}
log('Building web app');
execSync('npm run build -w @hireflow/web', { cwd: root, stdio: 'inherit', env: webEnv });
cpSync(join(root, 'apps', 'web', 'dist'), join(out, 'static'), { recursive: true });

// ---------------------------------------------------------------------------
// 2. API function. Our TypeScript (shared lib + services) is bundled into one
//    file; npm dependencies stay external and are traced and copied next to it.
// ---------------------------------------------------------------------------
log('Bundling API function');
const entry = join(funcDir, 'index.mjs');
await build({
  entryPoints: [join(root, 'services', 'serverless', 'src', 'handler.ts')],
  outfile: entry,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'warning',
  plugins: [
    {
      // Bundle workspace code, keep every npm package external.
      name: 'externalize-node-modules',
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, (args) => {
          if (args.kind === 'entry-point' || isAbsolute(args.path)) return undefined;
          if (args.path.startsWith('@hireflow/') || args.path.startsWith('node:')) return undefined;
          return { path: args.path, external: true };
        });
      },
    },
  ],
});

log('Tracing function dependencies');
const { fileList, warnings } = await nodeFileTrace([entry], { base: root, processCwd: root });
for (const w of warnings) console.warn(`  trace warning: ${String(w?.message ?? w).split("\n")[0]}`);
let copied = 0;
for (const file of fileList) {
  const src = join(root, file);
  if (src === entry) continue;
  // The bundle lives at the function root, so dependencies go to <func>/node_modules/...
  const rel = relative(root, src);
  if (!rel.startsWith('node_modules')) continue;
  const dest = join(funcDir, rel);
  if (statSync(src).isDirectory()) continue;
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest, { dereference: true });
  copied++;
}
console.log(`  ${copied} dependency files copied`);

const maxDuration = Number(process.env.FUNCTION_MAX_DURATION || 300);
const vcConfig = {
  runtime: 'nodejs22.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  shouldAddHelpers: false, // raw req/res: Fastify reads the body stream itself
  shouldAddSourcemapSupport: false,
  supportsResponseStreaming: true,
  maxDuration,
  ...(process.env.FUNCTION_MEMORY ? { memory: Number(process.env.FUNCTION_MEMORY) } : {}),
  ...(process.env.FUNCTION_REGION ? { regions: process.env.FUNCTION_REGION.split(',').map((s) => s.trim()) } : {}),
};
writeFileSync(join(funcDir, '.vc-config.json'), JSON.stringify(vcConfig, null, 2));
writeFileSync(join(funcDir, 'package.json'), JSON.stringify({ type: 'module' }));

// ---------------------------------------------------------------------------
// 3. Routing + cron jobs
// ---------------------------------------------------------------------------
// Keep in sync with the `jobs` declared in services/*/src/app.ts.
const JOBS = [
  { name: 'email-outbox', cron: '* * * * *' },
  { name: 'assessment-lifecycle', cron: '* * * * *' },
  { name: 'interview-maintenance', cron: '* * * * *' },
  { name: 'offer-expiry', cron: '*/5 * * * *' },
  { name: 'resume-inbox', cron: '*/5 * * * *' },
];
const cronMode = (process.env.VERCEL_CRONS || 'daily').toLowerCase();
const crons =
  cronMode === 'off'
    ? []
    : cronMode === 'daily'
      ? [{ path: '/api/cron/all', schedule: '0 3 * * *' }]
      : JOBS.map((j) => ({ path: `/api/cron/${j.name}`, schedule: j.cron }));

const config = {
  version: 3,
  routes: [
    { src: '^/assets/(.*)$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
    // The original path is passed along explicitly (the handler also accepts an unmodified URL).
    { src: '^/api(/.*)?$', dest: '/api?__path=$1' },
    { handle: 'filesystem' },
    // SPA fallback: every other path renders the React app
    { src: '^/(.*)$', dest: '/index.html', headers: { 'cache-control': 'no-cache' } },
  ],
  crons,
};
writeFileSync(join(out, 'config.json'), JSON.stringify(config, null, 2));

log(`Done: static app + 1 function (maxDuration ${maxDuration}s), ${crons.length} cron job(s) [VERCEL_CRONS=${cronMode}]`);
