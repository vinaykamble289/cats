import type { ServiceOptions } from '@hireflow/shared';
import { aiRoutes } from './routes/ai.js';

export const service: ServiceOptions = {
  name: 'ai',
  routes: aiRoutes,
};
