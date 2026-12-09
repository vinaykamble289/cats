import { INTERNAL_KEY_HEADER, USER_HEADERS, type ServiceName } from '@hireflow/shared';

/** Authenticated routes: /api/<prefix>/* -> <service>/<prefix>/* */
export const PRIVATE_ROUTES: [prefix: string, service: ServiceName][] = [
  ['/me', 'identity'],
  ['/users', 'identity'],
  ['/departments', 'identity'],
  ['/jobs', 'jobs'],
  ['/candidates', 'talent'],
  ['/applications', 'talent'],
  ['/reviews', 'talent'],
  ['/tests', 'assessment'],
  ['/invitations', 'assessment'],
  ['/rounds', 'interview'],
  ['/offers', 'offer'],
  ['/onboarding', 'onboarding'],
  ['/bgv-vendors', 'onboarding'],
  ['/document-types', 'onboarding'],
  ['/ai', 'ai'],
  ['/emails', 'notification'],
  ['/templates', 'notification'],
  ['/activity', 'notification'],
];

/** Candidate-facing routes (token based, no login): /api/public/<prefix>/* -> <service>/public/<prefix>/* */
export const PUBLIC_ROUTES: [prefix: string, service: ServiceName][] = [
  ['/careers', 'jobs'],
  ['/apply', 'talent'],
  ['/assessment', 'assessment'],
  ['/interview', 'interview'],
  ['/offer', 'offer'],
  ['/onboarding', 'onboarding'],
];

export const SERVICES: ServiceName[] = ['db', 'identity', 'jobs', 'talent', 'assessment', 'interview', 'offer', 'onboarding', 'ai', 'notification'];

export function stripSpoofableHeaders<H extends Record<string, string | string[] | undefined>>(headers: H): H {
  const out: Record<string, string | string[] | undefined> = { ...headers };
  delete out[INTERNAL_KEY_HEADER];
  for (const h of Object.values(USER_HEADERS)) delete out[h];
  delete out.authorization;
  return out as H;
}
