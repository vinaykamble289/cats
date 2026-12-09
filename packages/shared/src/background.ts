import { waitUntil } from '@vercel/functions';
import type { FastifyBaseLogger } from 'fastify';

/**
 * Runs `task` after the current request has been answered, without blocking it.
 *
 * Long-running processes simply keep the promise alive. On Vercel the task is
 * registered with `waitUntil`, so the function instance stays up until it finishes
 * (bounded by the function's maxDuration) instead of being frozen mid-work.
 * Errors are logged, never thrown.
 */
export function runInBackground(label: string, task: () => Promise<unknown>, log?: FastifyBaseLogger): void {
  const done = new Promise<void>((resolve) => {
    // setImmediate: start after the caller's current tick (e.g. after its transaction commits).
    setImmediate(() => {
      task()
        .catch((err) => (log ? log.error({ err }, `${label} failed`) : console.error(`${label} failed`, err)))
        .finally(resolve);
    });
  });
  waitUntil(done);
}
