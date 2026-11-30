import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { authApi } from '../api/endpoints';
import { errorCode, errorDetails, errorMessage } from '../api/http';
import { GoogleButton } from '../components/common/GoogleButton';
import { IconChat, IconLock } from '../components/common/Icons';
import { Spinner } from '../components/common/ui';
import { useAuth } from '../store/authStore';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Navigation state passed to the verify-email page. */
interface VerifyState {
  email: string;
  retryAfter?: number;
}

function AuthLayout({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <div className="relative flex min-h-full flex-col items-center bg-panel px-4 py-10 dark:bg-chat-dark">
      <div className="absolute inset-x-0 top-0 h-56 bg-brand dark:bg-panel-dark" aria-hidden="true" />
      <div className="relative mb-6 flex items-center gap-2 self-center text-white sm:mt-6">
        <IconChat className="h-8 w-8" />
        <span className="text-lg font-semibold tracking-wide">LinkUp</span>
      </div>
      <main className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-xl sm:p-8 dark:bg-surface-dark">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-1 mb-6 text-sm text-muted dark:text-muted-dark">{subtitle}</p>
        {children}
      </main>
      <p className="relative mt-6 flex items-center gap-1.5 text-xs text-muted dark:text-muted-dark">
        <IconLock className="h-3.5 w-3.5" /> Passwords are hashed and never stored in plain text
      </p>
    </div>
  );
}

function Field({ label, error, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <input className="input" aria-invalid={Boolean(error)} {...props} />
      {error && <span className="mt-1 block text-xs text-red-600 dark:text-red-400">{error}</span>}
    </label>
  );
}

export function LoginPage() {
  const login = useAuth((s) => s.login);
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const goToApp = () => {
    const from = (location.state as { from?: string } | null)?.from;
    navigate(from && !['/login', '/register', '/verify-email'].includes(from) ? from : '/', { replace: true });
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address';
    if (!password) next.password = 'Enter your password';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      await login(email.trim(), password);
      goToApp();
    } catch (err) {
      if (errorCode(err) === 'EMAIL_NOT_VERIFIED') {
        const details = errorDetails<VerifyState>(err);
        toast(errorMessage(err), { icon: '📧' });
        navigate('/verify-email', { state: { email: details?.email ?? email.trim(), retryAfter: details?.retryAfter } });
      } else {
        toast.error(errorMessage(err, 'Login failed'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to continue your conversations.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} autoFocus />
        <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
        <button type="submit" className="btn-primary w-full" disabled={submitting}>
          {submitting && <Spinner className="h-4 w-4" />} Log in
        </button>
      </form>
      <GoogleButton onSuccess={goToApp} />
      <p className="mt-6 text-center text-sm text-muted dark:text-muted-dark">
        New here?{' '}
        <Link to="/register" className="font-medium text-brand hover:underline">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const register = useAuth((s) => s.register);
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const update = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const name = form.name.trim();
    if (name.length < 2 || name.length > 50) next.name = 'Name must be 2–50 characters';
    if (!EMAIL_RE.test(form.email.trim())) next.email = 'Enter a valid email address';
    if (form.password.length < 8) next.password = 'Use at least 8 characters';
    if (form.confirm !== form.password) next.confirm = "Passwords don't match";
    setErrors(next);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      const pending = await register(name, form.email.trim(), form.password);
      toast.success(`We sent a 6-digit code to ${pending.email}`);
      navigate('/verify-email', { state: pending satisfies VerifyState });
    } catch (err) {
      toast.error(errorMessage(err, 'Sign up failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Create your account" subtitle="It only takes a few seconds.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Name" autoComplete="name" value={form.name} onChange={update('name')} error={errors.name} autoFocus />
        <Field label="Email" type="email" autoComplete="email" value={form.email} onChange={update('email')} error={errors.email} />
        <Field label="Password" type="password" autoComplete="new-password" value={form.password} onChange={update('password')} error={errors.password} />
        <Field label="Confirm password" type="password" autoComplete="new-password" value={form.confirm} onChange={update('confirm')} error={errors.confirm} />
        <button type="submit" className="btn-primary w-full" disabled={submitting}>
          {submitting && <Spinner className="h-4 w-4" />} Sign up
        </button>
      </form>
      <GoogleButton onSuccess={() => navigate('/', { replace: true })} />
      <p className="mt-6 text-center text-sm text-muted dark:text-muted-dark">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-brand hover:underline">
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}

/** Step 2 of sign-up: enter the 6-digit code from the verification email. */
export function VerifyEmailPage() {
  const location = useLocation();
  const state = location.state as VerifyState | null;
  const email = state?.email ?? new URLSearchParams(location.search).get('email') ?? '';
  if (!email) return <Navigate to="/register" replace />;
  return <VerifyEmailForm email={email} initialCooldown={state?.retryAfter ?? 60} />;
}

function VerifyEmailForm({ email, initialCooldown }: { email: string; initialCooldown: number }) {
  const verifyEmail = useAuth((s) => s.verifyEmail);
  const navigate = useNavigate();
  const config = useQuery({ queryKey: ['authConfig'], queryFn: authApi.config, staleTime: Infinity });
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(initialCooldown);
  const inputRef = useRef<HTMLInputElement>(null);

  // Countdown for the "Resend code" button.
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const submit = async (value: string) => {
    if (!/^\d{6}$/.test(value) || submitting) return;
    setSubmitting(true);
    try {
      await verifyEmail(email, value);
      toast.success('Email verified. Welcome to LinkUp!');
      navigate('/', { replace: true });
    } catch (err) {
      if (errorCode(err) === 'ALREADY_VERIFIED') {
        toast.success('Your email is already verified. Please log in.');
        navigate('/login', { replace: true });
        return;
      }
      toast.error(errorMessage(err, 'Verification failed'));
      setCode('');
      inputRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  const resend = async () => {
    setResending(true);
    try {
      const { retryAfter } = await authApi.resendVerification(email);
      setCooldown(retryAfter);
      toast.success('A new code is on its way');
    } catch (err) {
      const retryAfter = errorDetails<{ retryAfter?: number }>(err)?.retryAfter;
      if (retryAfter) setCooldown(retryAfter);
      toast.error(errorMessage(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Check your email"
      subtitle={
        <>
          We sent a 6-digit code to <span className="font-medium text-ink dark:text-ink-dark">{email}</span>. It expires in 15 minutes.
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(code);
        }}
        className="space-y-4"
      >
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Verification code</span>
          <input
            ref={inputRef}
            className="input text-center font-mono text-2xl tracking-[0.5em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="••••••"
            value={code}
            autoFocus
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCode(digits);
              if (digits.length === 6) void submit(digits); // submit as soon as all 6 digits are in
            }}
          />
        </label>
        <button type="submit" className="btn-primary w-full" disabled={code.length !== 6 || submitting}>
          {submitting && <Spinner className="h-4 w-4" />} Verify email
        </button>
      </form>

      {config.data?.emailDelivery === 'console' && (
        <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">
          Development mode: no email server is configured, so the code is printed in the server terminal.
        </p>
      )}

      <div className="mt-6 flex flex-col items-center gap-2 text-sm text-muted dark:text-muted-dark">
        <p>
          Didn't get it? Check spam, or{' '}
          <button type="button" className="font-medium text-brand hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline" onClick={() => void resend()} disabled={cooldown > 0 || resending}>
            {cooldown > 0 ? `resend in ${cooldown}s` : 'resend the code'}
          </button>
        </p>
        <Link to="/register" className="hover:underline">
          Use a different email
        </Link>
      </div>
    </AuthLayout>
  );
}
