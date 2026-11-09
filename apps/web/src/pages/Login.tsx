import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { CheckCircle2, Mail } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { COMPANY_NAME } from '@/lib/format';
import { Button, Field, Input, Segmented } from '@/components/ui';

export default function Login() {
  const { session, loading } = useAuth();
  const location = useLocation();
  const [mode, setMode] = useState<'password' | 'magic'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [isRecovery] = useState(() => window.location.hash.includes('type=invite') || window.location.hash.includes('type=recovery'));
  const [newPassword, setNewPassword] = useState('');

  const from = (location.state as { from?: string } | null)?.from ?? '/';

  if (!loading && session && !isRecovery) return <Navigate to={from} replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'password') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/login`, shouldCreateUser: false } });
        if (error) throw error;
        setSent(true);
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function setPasswordForInvite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success('Password set. Welcome aboard!');
    window.location.replace('/');
  }

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-violet-600 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-white/15 font-bold backdrop-blur">H</div>
          <span className="text-lg font-semibold">HireFlow</span>
        </div>
        <div className="max-w-md">
          <h1 className="text-4xl leading-tight font-semibold tracking-tight">Hire faster, from job post to first day.</h1>
          <ul className="mt-8 space-y-3 text-sm text-white/85">
            {['AI resume parsing & job matching', 'Reviewer workflows & proctored assessments', 'AI interviews, offers & negotiation', 'Pre-joining documents & background checks'].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-emerald-300" /> {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-white/60">{COMPANY_NAME} · Talent Acquisition</p>
        <div className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full bg-white/10 blur-3xl" />
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <div className="flex size-10 items-center justify-center rounded-xl bg-brand-600 font-bold text-white">H</div>
          </div>
          {isRecovery && session ? (
            <form onSubmit={setPasswordForInvite} className="space-y-5">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight">Set your password</h2>
                <p className="mt-1 text-sm text-zinc-500">You were invited to HireFlow. Choose a password to finish setting up your account.</p>
              </div>
              <Field label="New password">
                <Input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoFocus />
              </Field>
              <Button type="submit" className="w-full" size="lg" loading={busy}>
                Save & continue
              </Button>
            </form>
          ) : sent ? (
            <div className="text-center">
              <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                <Mail className="size-6" />
              </div>
              <h2 className="text-xl font-semibold">Check your inbox</h2>
              <p className="mt-2 text-sm text-zinc-500">We sent a sign-in link to {email}.</p>
              <Button variant="ghost" className="mt-6" onClick={() => setSent(false)}>
                Use a different email
              </Button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-5">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight">Welcome back</h2>
                <p className="mt-1 text-sm text-zinc-500">Sign in to your recruiting workspace.</p>
              </div>
              <Segmented
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'password', label: 'Password' },
                  { value: 'magic', label: 'Email link' },
                ]}
              />
              <Field label="Work email">
                <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" autoFocus />
              </Field>
              {mode === 'password' && (
                <Field label="Password">
                  <Input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                </Field>
              )}
              <Button type="submit" className="w-full" size="lg" loading={busy}>
                {mode === 'password' ? 'Sign in' : 'Send sign-in link'}
              </Button>
              <p className="text-center text-xs text-zinc-500">Access is by invitation only. The first person to sign in becomes the workspace admin.</p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
