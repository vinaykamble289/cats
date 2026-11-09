import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Briefcase,
  ClipboardCheck,
  FileSearch,
  Handshake,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu as MenuIcon,
  Settings,
  ShieldCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { COMPANY_NAME, ROLE_LABEL } from '@/lib/format';
import type { Role } from '@/lib/types';
import { Avatar, Menu, cx } from '../ui';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  roles?: Role[]; // undefined = everyone
}

const NAV: { section?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '/', label: 'Dashboard', icon: <LayoutDashboard className="size-4" /> },
      { to: '/jobs', label: 'Jobs', icon: <Briefcase className="size-4" />, roles: ['recruiter', 'hiring_manager'] },
      { to: '/candidates', label: 'Candidates', icon: <Users className="size-4" />, roles: ['recruiter', 'hiring_manager'] },
      { to: '/reviews', label: 'Resume reviews', icon: <FileSearch className="size-4" /> },
    ],
  },
  {
    section: 'Hiring pipeline',
    items: [
      { to: '/assessments', label: 'Assessments', icon: <ClipboardCheck className="size-4" />, roles: ['recruiter', 'hiring_manager'] },
      { to: '/interviews', label: 'Interviews', icon: <Video className="size-4" />, roles: ['recruiter', 'hiring_manager', 'interviewer'] },
      { to: '/offers', label: 'Offers', icon: <Handshake className="size-4" />, roles: ['recruiter', 'hiring_manager'] },
      { to: '/onboarding', label: 'Pre-joining & BGV', icon: <ShieldCheck className="size-4" />, roles: ['recruiter'] },
    ],
  },
  {
    section: 'Workspace',
    items: [
      { to: '/emails', label: 'Email log', icon: <Mail className="size-4" />, roles: ['recruiter'] },
      { to: '/settings', label: 'Settings', icon: <Settings className="size-4" />, roles: ['recruiter'] },
    ],
  },
];

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { me, hasRole, signOut } = useAuth();
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <div className="flex size-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white shadow-sm shadow-brand-600/30">H</div>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-zinc-900">HireFlow</p>
          <p className="text-[11px] text-zinc-500">{COMPANY_NAME}</p>
        </div>
      </div>
      <nav className="scroll-thin flex-1 space-y-6 overflow-y-auto px-3 py-2">
        {NAV.map((group, gi) => {
          const items = group.items.filter((i) => !i.roles || hasRole(...i.roles));
          if (!items.length) return null;
          return (
            <div key={gi}>
              {group.section && <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">{group.section}</p>}
              <div className="space-y-0.5">
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cx(
                        'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                        isActive ? 'bg-brand-50 text-brand-700' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
                      )
                    }
                  >
                    {item.icon}
                    {item.label}
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-zinc-200 p-3">
        <Menu
          align="left"
          trigger={
            <button className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-left hover:bg-zinc-100">
              <Avatar name={me?.fullName || me?.email} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-900">{me?.fullName || me?.email}</p>
                <p className="truncate text-xs text-zinc-500">{me ? ROLE_LABEL[me.role] : ''}</p>
              </div>
            </button>
          }
          items={[{ label: 'Sign out', icon: <LogOut className="size-4" />, onClick: () => void signOut() }]}
        />
      </div>
    </div>
  );
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 border-r border-zinc-200 bg-white lg:block">
        <Sidebar />
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-zinc-950/30" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white shadow-xl">
            <button className="absolute top-4 right-3 cursor-pointer p-1 text-zinc-400" onClick={() => setMobileOpen(false)}>
              <X className="size-5" />
            </button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-3 border-b border-zinc-200 bg-white px-4 lg:hidden">
          <button className="cursor-pointer rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100" onClick={() => setMobileOpen(true)}>
            <MenuIcon className="size-5" />
          </button>
          <span className="font-semibold">HireFlow</span>
        </header>
        <main key={location.pathname.split('/')[1]} className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
