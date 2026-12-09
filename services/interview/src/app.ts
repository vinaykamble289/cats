import type { ServiceOptions } from '@hireflow/shared';
import { sql } from './db.js';
import { runMaintenance } from './lib/rounds.js';
import { publicRoutes } from './routes/public.js';
import { roundRoutes } from './routes/rounds.js';

export const service: ServiceOptions = {
  name: 'interview',
  routes: async (app) => {
    await roundRoutes(app);
    await publicRoutes(app);
  },
  healthCheck: () => sql`select 1`,
  jobs: [{ name: 'interview-maintenance', intervalMs: 60_000, cron: '* * * * *', run: (log) => runMaintenance(log) }],
  onClose: async () => {
    await sql.end({ timeout: 5 });
  },
};
