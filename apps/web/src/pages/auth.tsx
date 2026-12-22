import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { Mark } from '../components/layout/app-shell';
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
    <div className="grid min-h-dvh content-start lg:content-stretch lg:grid-cols-[1fr_minmax(0,560px)]">
      <section className="relative overflow-hidden bg-stage px-6 pb-9 pt-7 text-white lg:flex lg:flex-col lg:justify-between lg:px-14 lg:py-12">
        <p className="flex items-center gap-3">
          <Mark className="size-10 rounded-[11px] ring-1 ring-stage-line" />
          <span className="display text-[24px]">{config?.brandName ?? 'SurTaal'}</span>
        </p>
        <div className="relative z-10 mt-7 max-w-[620px] lg:mt-0">
          <p className="display text-[38px] sm:text-[52px] lg:text-[clamp(46px,9vh,76px)]">
            Sing.
            <br />
            We’ll find the stage.
          </p>
          <p className="mt-4 max-w-md text-[16px] text-stage-soft lg:mt-6 lg:text-[19px]">Contests and auditions from across India, read off their posters, with a nudge before each one closes.</p>
        </div>
        <svg viewBox="0 0 640 150" preserveAspectRatio="none" className="mt-8 hidden max-h-[20vh] w-full lg:block" aria-hidden fill="none" strokeLinecap="round">
          <path d="M-10 96C50 20 110 20 170 96s120 76 180 0 120-76 180 0 120 76 180 0" stroke="#FFC21A" strokeWidth="20" />
          <path d="M-10 134C50 58 110 58 170 134s120 76 180 0 120-76 180 0 120 76 180 0" stroke="#FF6FA3" strokeWidth="6" />
        </svg>
      </section>

      <section className="flex flex-col px-6 py-9 sm:px-12 lg:justify-center lg:py-12">
        <h1 className="display text-[34px]">{mode === 'login' ? 'Sign in' : 'Create your account'}</h1>
        <p className="mt-2 text-muted">
          {closed ? (
            mode === 'login' ? 'For existing accounts only.' : 'Sign-up is closed. This site already has all its accounts.'
          ) : mode === 'login' ? (
            <>
              New here?{' '}
              <Link to="/register" className="text-leaf hover:underline">
                Create an account
              </Link>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <Link to="/login" className="text-leaf hover:underline">
                Sign in
              </Link>
            </>
          )}
        </p>

        {closed && mode === 'register' ? (
          <Link to="/login" className="mt-6 text-leaf hover:underline">
            Go to sign in
          </Link>
        ) : (
        <form onSubmit={submit} className="mt-7 flex w-full max-w-md flex-col gap-5" noValidate>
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
