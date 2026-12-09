import { optional, type ServiceOptions } from '@hireflow/shared';
import { sql } from './db.js';
import { applicationRoutes } from './routes/applications.js';
import { candidateRoutes } from './routes/candidates.js';
import { internalRoutes } from './routes/internal.js';
import { publicRoutes } from './routes/public.js';
import { reviewRoutes } from './routes/reviews.js';
import { pollInbox } from './workers/imap.js';

export const service: ServiceOptions = {
  name: 'talent',
  multipartMaxMb: 10,
  healthCheck: () => sql`select 1`,
  routes: async (app) => {
    await candidateRoutes(app);
    await applicationRoutes(app);
    await reviewRoutes(app);
    await publicRoutes(app);
    await internalRoutes(app);
  },
  jobs: [
    {
      // Resume inbox import; a no-op unless IMAP_HOST is set.
      name: 'resume-inbox',
      intervalMs: Math.max(30, Number(optional('IMAP_POLL_SECONDS', '120'))) * 1000,
      cron: '*/5 * * * *',
      run: (log) => pollInbox(log),
    },
  ],
  onClose: () => sql.end({ timeout: 5 }),
};
