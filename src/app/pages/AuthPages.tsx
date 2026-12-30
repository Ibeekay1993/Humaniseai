import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/input';
import { useAuth } from '@/features/authentication/AuthContext';
import { authSchema, emailOnlySchema } from '@/lib/validation/schemas';
import { supabaseConfigMessage } from '@/lib/supabase/client';

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section className="dot-grid-bg flex min-h-[calc(100vh-10rem)] items-center justify-center px-4 py-14">
      <Card className="w-full max-w-md p-6 sm:p-8 shadow-editor">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </Card>
    </section>
  );
}

export function LoginPage() {
  const { signIn, isConfigured } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = authSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid credentials.');
      return;
    }
    setSubmitting(true);
    const res = await signIn(parsed.data.email, parsed.data.password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    navigate('/dashboard');
  };

  return (
    <AuthShell title="Log in" subtitle="Access your word allowance and saved writing history.">
      {!isConfigured && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {supabaseConfigMessage}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="login-email" className="text-xs font-semibold">Email</label>
          <Input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="login-password" className="text-xs font-semibold">Password</label>
            <Link to="/reset-password" className="text-xs text-primary hover:underline">Forgot password?</Link>
          </div>
          <Input id="login-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        </div>
        {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
        <Button type="submit" variant="brand" className="w-full" disabled={submitting || !isConfigured}>
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Log in
        </Button>
      </form>
      <p className="mt-5 text-center text-xs text-muted-foreground">
        Don&apos;t have an account?{' '}
        <Link to="/signup" className="font-semibold text-primary hover:underline">Create one</Link>
      </p>
    </AuthShell>
  );
}

export function SignupPage() {
  const { signUp, isConfigured } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const parsed = authSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check your details.');
      return;
    }
    setSubmitting(true);
    const res = await signUp(parsed.data.email, parsed.data.password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.needsVerification) {
      setInfo('Check your inbox to confirm your email address, then log in.');
    } else {
      navigate('/dashboard');
    }
  };

  return (
    <AuthShell title="Create account" subtitle="Start with a free monthly allowance and private history.">
      {!isConfigured && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {supabaseConfigMessage}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="signup-email" className="text-xs font-semibold">Email</label>
          <Input id="signup-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="signup-password" className="text-xs font-semibold">Password (min 8 characters)</label>
          <Input id="signup-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" />
        </div>
        {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
        {info && <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{info}</p>}
        <Button type="submit" variant="brand" className="w-full" disabled={submitting || !isConfigured}>
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Create free account
        </Button>
      </form>
      <p className="mt-5 text-center text-xs text-muted-foreground">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-primary hover:underline">Log in</Link>
      </p>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const { resetPassword, isConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = emailOnlySchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid email.');
      return;
    }
    setSubmitting(true);
    const res = await resetPassword(parsed.data.email);
    setSubmitting(false);
    if (res.error) setError(res.error);
    else setSent(true);
  };

  return (
    <AuthShell title="Reset password" subtitle="We’ll email you a link to set a new password.">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="reset-email" className="text-xs font-semibold">Email</label>
          <Input id="reset-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
        {sent && <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Password reset link sent if an account exists for that email.</p>}
        <Button type="submit" variant="brand" className="w-full" disabled={submitting || !isConfigured}>
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Send reset link
        </Button>
      </form>
      <p className="mt-5 text-center text-xs text-muted-foreground">
        <Link to="/login" className="font-semibold text-primary hover:underline">Back to log in</Link>
      </p>
    </AuthShell>
  );
}
