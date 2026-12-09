import type { ServiceOptions } from '@hireflow/shared';
import { sql } from './db.js';
import { invitationRoutes } from './routes/invitations.js';
import { publicRoutes } from './routes/public.js';
import { testRoutes } from './routes/tests.js';
import { runLifecycle } from './workers/lifecycle.js';

export const service: ServiceOptions = {
  name: 'assessment',
  healthCheck: () => sql`select 1`,
  routes: async (app) => {
    await testRoutes(app);
    await invitationRoutes(app);
    await publicRoutes(app);
  },
  jobs: [{ name: 'assessment-lifecycle', intervalMs: 60_000, cron: '* * * * *', run: runLifecycle }],
  onClose: () => sql.end({ timeout: 5 }),
};
