import type { ServiceOptions } from '@hireflow/shared';
import { sql } from './db.js';
import { drainOutbox, verifySmtp } from './mailer.js';
import { emailRoutes } from './routes/emails.js';
import { templateRoutes } from './routes/templates.js';
import { activityRoutes } from './routes/activity.js';

export const service: ServiceOptions = {
  name: 'notification',
  healthCheck: () => sql`select 1`,
  routes: async (app) => {
    await emailRoutes(app);
    await templateRoutes(app);
    await activityRoutes(app);
  },
  jobs: [
    // Outbox delivery and retries. In serverless mode new emails are also sent right after
    // they are queued (see routes/emails.ts); the cron only picks up retries and stragglers.
    { name: 'email-outbox', intervalMs: 5_000, cron: '* * * * *', run: (log, signal) => drainOutbox(log, signal) },
  ],
  workers: [(_signal, app) => void verifySmtp(app.log)],
  onClose: () => sql.end(),
};
