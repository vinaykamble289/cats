import type { ReactNode } from 'react';
import { COMPANY_NAME } from '@/lib/format';
import { cx } from '../ui';

/** Minimal branded layout for candidate-facing pages (careers, test, interview, offer, documents). */
export function PortalShell({ children, wide, bare }: { children: ReactNode; wide?: boolean; bare?: boolean }) {
  return (
    <div className="min-h-full bg-gradient-to-b from-brand-50/70 via-white to-white">
      {!bare && (
        <header className="border-b border-zinc-100 bg-white/70 backdrop-blur">
          <div className={cx('mx-auto flex h-14 items-center gap-2.5 px-4', wide ? 'max-w-6xl' : 'max-w-3xl')}>
            <div className="flex size-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white">{COMPANY_NAME.charAt(0)}</div>
            <span className="text-sm font-semibold text-zinc-900">{COMPANY_NAME}</span>
            <span className="text-sm text-zinc-400">· Careers</span>
          </div>
        </header>
      )}
      <main className={cx('mx-auto px-4 py-8 sm:py-12', wide ? 'max-w-6xl' : 'max-w-3xl')}>{children}</main>
      {!bare && <footer className="pb-8 text-center text-xs text-zinc-400">Powered by HireFlow</footer>}
    </div>
  );
}

/** Centered message card for portal states (expired link, submitted, etc.) */
export function PortalMessage({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
      {icon && <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">{icon}</div>}
      <h1 className="text-lg font-semibold text-zinc-900">{title}</h1>
      {children && <div className="mt-2 text-sm text-zinc-600">{children}</div>}
    </div>
  );
}
