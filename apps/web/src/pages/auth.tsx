import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { Logo } from '../components/layout/app-shell';
import { Button } from '../components/ui/button';
import { Field, Input } from '../components/ui/form';
import { useLogin, useRegister, useSession } from '../lib/auth';
import { useConfig } from '../lib/queries';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { data: session } = useSession();
  const { data: config } = useConfig();
  const login = useLogin();
  const register = useRegister();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '', displayName: '' });
  const closed = config?.signUpOpen === false;
  const m = mode === 'login' ? login : register;
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  // Once a session exists, send new accounts to onboarding and returning users back where they were.
  if (session?.user) return <Navigate to={mode === 'register' && register.isSuccess ? '/settings?welcome=1' : from} replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'login') login.mutate({ email: form.email, password: form.password });
    else register.mutate(form);
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,560px)]">
      <section className="relative hidden overflow-hidden bg-ink px-14 py-12 text-white lg:flex lg:flex-col lg:justify-between">
        <span className="display text-[22px]">{config?.brandName ?? 'SurTaal'}</span>
        <div className="max-w-md">
          <p className="display text-[44px] leading-[1.05]">Find singing opportunities without searching for them.</p>
          <p className="mt-5 text-lg text-white/75">
            Competitions and auditions from posters, websites and channels across India, read for you, with deadlines you won’t miss.
          </p>
        </div>
        <svg viewBox="0 0 600 120" className="w-full text-marigold" aria-hidden>
          <path d="M0 80c50-60 100-60 150 0s100 60 150 0 100-60 150 0 100 60 150 0" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
          {Array.from({ length: 16 }, (_, i) => (
            <rect key={i} x={i * 38 + 4} y={108} width={i % 4 === 0 ? 22 : 10} height={i % 4 === 0 ? 8 : 4} rx={2} fill={i % 4 === 0 ? '#fff' : 'rgba(255,255,255,0.35)'} />
          ))}
        </svg>
      </section>

      <section className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mb-10 lg:hidden">
          <Logo name={config?.brandName ?? 'SurTaal'} />
        </div>
        <h1 className="display text-[34px]">{mode === 'login' ? 'Sign in' : 'Create your account'}</h1>
        <p className="mt-2 text-muted">
          {closed ? (
            mode === 'login' ? 'For existing accounts only.' : 'Sign-up is closed. This site already has all its accounts.'
          ) : mode === 'login' ? (
            <>
              New here?{' '}
              <Link to="/register" className="text-peacock hover:underline">
                Create an account
              </Link>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <Link to="/login" className="text-peacock hover:underline">
                Sign in
              </Link>
            </>
          )}
        </p>

        {closed && mode === 'register' ? (
          <Link to="/login" className="mt-6 text-peacock hover:underline">
            Go to sign in
          </Link>
        ) : (
        <form onSubmit={submit} className="mt-8 flex max-w-sm flex-col gap-5" noValidate>
          {mode === 'register' ? (
            <Field label="Your name">
              {(id) => <Input id={id} autoComplete="name" required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />}
            </Field>
          ) : null}
          <Field label="Email">
            {(id) => <Input id={id} type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}
          </Field>
          <Field label="Password" hint={mode === 'register' ? 'At least 10 characters' : undefined}>
            {(id, desc) => (
              <Input
                id={id}
                type="password"
                aria-describedby={desc}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={mode === 'register' ? 10 : undefined}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            )}
          </Field>
          {m.error ? (
            <p role="alert" className="text-sm text-danger">
              {m.error.message}
            </p>
          ) : null}
          <Button type="submit" size="lg" loading={m.isPending}>
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </Button>
        </form>
        )}
      </section>
    </div>
  );
}
