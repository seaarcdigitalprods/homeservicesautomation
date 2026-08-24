'use client';

import { AlertCircle, CheckCircle2, LoaderCircle, LockKeyhole } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import type { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
  workEmailSchema,
  type ResetPasswordValues,
  type SignInValues,
  type SignUpValues,
} from '@/lib/auth/schemas';
import { browserAuthService } from '@/lib/auth/browser-service';
import type { AuthService } from '@/lib/auth/service';

type FormErrors = Record<string, string | undefined>;

function errorsFor<T extends z.ZodType>(schema: T, values: unknown): FormErrors | null {
  const result = schema.safeParse(values);
  if (result.success) return null;
  return Object.fromEntries(
    result.error.issues.map((issue) => [String(issue.path[0]), issue.message]),
  );
}

function FieldError({ message }: { message?: string }) {
  return message ? <p className="mt-1.5 text-xs text-danger">{message}</p> : null;
}

function AuthNotice({
  children,
  type = 'error',
}: {
  children: string;
  type?: 'error' | 'success';
}) {
  const Icon = type === 'error' ? AlertCircle : CheckCircle2;
  return (
    <div
      className={
        type === 'error'
          ? 'mb-5 flex gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2.5 text-xs leading-5 text-danger'
          : 'mb-5 flex gap-2 rounded-lg border border-success/20 bg-success-soft px-3 py-2.5 text-xs leading-5 text-success'
      }
      role={type === 'error' ? 'alert' : 'status'}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {children}
    </div>
  );
}

function SubmitButton({ pending, children }: { pending: boolean; children: string }) {
  return (
    <Button className="mt-2 min-h-[47px] w-full" type="submit" disabled={pending}>
      {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
      {pending ? 'Please wait…' : children}
    </Button>
  );
}

function AuthFooter() {
  return (
    <>
      <p className="mt-5 text-center text-[11px] leading-5 text-faint">
        By continuing, you agree to the Terms of Service and Privacy Policy.
      </p>
      <p className="mt-7 flex items-center justify-center gap-1.5 text-center text-[11px] text-faint">
        <LockKeyhole className="size-3.5" aria-hidden="true" />
        Your data is encrypted and never used to train shared models.
      </p>
    </>
  );
}

export function SignInForm({ service = browserAuthService }: { service?: AuthService }) {
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [notice, setNotice] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as unknown as SignInValues;
    const errors = errorsFor(signInSchema, values);
    setFieldErrors(errors ?? {});
    setNotice(undefined);
    if (errors) return;
    setPending(true);
    const result = await service.signIn(values);
    setPending(false);
    if (!result.ok) setNotice(result.message);
  }

  return (
    <div className="w-full">
      <h1 className="text-3xl font-bold tracking-[-0.035em]">Welcome back</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        Use your workspace credentials to manage leads, estimates, and dispatch.
      </p>
      <form className="mt-7" noValidate onSubmit={submit}>
        {notice && <AuthNotice>{notice}</AuthNotice>}
        <label className="mb-4 block text-sm font-semibold" htmlFor="sign-in-email">
          Work email
          <Input
            className="mt-2 min-h-[46px]"
            id="sign-in-email"
            name="email"
            type="email"
            autoComplete="email"
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? 'sign-in-email-error' : undefined}
          />
          <FieldError message={fieldErrors.email} />
        </label>
        <label className="mb-4 block text-sm font-semibold" htmlFor="sign-in-password">
          <span className="flex items-center justify-between">
            Password
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-brand hover:underline"
            >
              Forgot password?
            </Link>
          </span>
          <Input
            className="mt-2 min-h-[46px]"
            id="sign-in-password"
            name="password"
            type="password"
            autoComplete="current-password"
            aria-invalid={Boolean(fieldErrors.password)}
          />
          <FieldError message={fieldErrors.password} />
        </label>
        <SubmitButton pending={pending}>Sign in to your workspace</SubmitButton>
      </form>
      <AuthFooter />
    </div>
  );
}

export function SignUpForm({
  service = browserAuthService,
  invitationToken,
}: {
  service?: AuthService;
  invitationToken?: string;
}) {
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [notice, setNotice] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as unknown as SignUpValues;
    const errors = errorsFor(signUpSchema, values);
    setFieldErrors(errors ?? {});
    setNotice(undefined);
    if (errors) return;
    setPending(true);
    const result = await service.signUp(values);
    setPending(false);
    if (!result.ok) setNotice(result.message);
  }

  return (
    <div className="w-full">
      <h1 className="text-3xl font-bold tracking-[-0.035em]">Create your workspace</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        Start with a guided home services workspace using clearly labeled demo data.
      </p>
      <form className="mt-7" noValidate onSubmit={submit}>
        {notice && <AuthNotice>{notice}</AuthNotice>}
        {invitationToken && (
          <input type="hidden" name="invitationToken" value={invitationToken} />
        )}
        <div className="mb-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold" htmlFor="sign-up-first-name">
            First name
            <Input
              className="mt-2 min-h-[46px]"
              id="sign-up-first-name"
              name="firstName"
              autoComplete="given-name"
              aria-invalid={Boolean(fieldErrors.firstName)}
            />
            <FieldError message={fieldErrors.firstName} />
          </label>
          <label className="block text-sm font-semibold" htmlFor="sign-up-last-name">
            Last name
            <Input
              className="mt-2 min-h-[46px]"
              id="sign-up-last-name"
              name="lastName"
              autoComplete="family-name"
              aria-invalid={Boolean(fieldErrors.lastName)}
            />
            <FieldError message={fieldErrors.lastName} />
          </label>
        </div>
        <label className="mb-4 block text-sm font-semibold" htmlFor="sign-up-email">
          Work email
          <Input
            className="mt-2 min-h-[46px]"
            id="sign-up-email"
            name="email"
            type="email"
            autoComplete="email"
            aria-invalid={Boolean(fieldErrors.email)}
          />
          <FieldError message={fieldErrors.email} />
        </label>
        <label className="mb-4 block text-sm font-semibold" htmlFor="sign-up-password">
          Password <span className="font-normal text-muted">(12+ characters)</span>
          <Input
            className="mt-2 min-h-[46px]"
            id="sign-up-password"
            name="password"
            type="password"
            autoComplete="new-password"
            aria-invalid={Boolean(fieldErrors.password)}
          />
          <FieldError message={fieldErrors.password} />
        </label>
        <SubmitButton pending={pending}>Create account</SubmitButton>
      </form>
      <AuthFooter />
    </div>
  );
}

export function ForgotPasswordForm({
  service = browserAuthService,
}: {
  service?: AuthService;
}) {
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [notice, setNotice] = useState<{ text: string; type: 'error' | 'success' }>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const errors = errorsFor(workEmailSchema, values);
    setFieldErrors(errors ?? {});
    setNotice(undefined);
    if (errors) return;
    setPending(true);
    const result = await service.requestPasswordReset(String(values.email));
    setPending(false);
    setNotice({
      text: result.ok
        ? 'If an account exists, a reset link is on its way.'
        : result.message,
      type: result.ok ? 'success' : 'error',
    });
  }

  return (
    <div className="w-full">
      <h1 className="text-3xl font-bold tracking-[-0.035em]">Reset your password</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        Enter your work email and we’ll send secure reset instructions.
      </p>
      <form className="mt-7" noValidate onSubmit={submit}>
        {notice && <AuthNotice type={notice.type}>{notice.text}</AuthNotice>}
        <label className="mb-4 block text-sm font-semibold" htmlFor="forgot-email">
          Work email
          <Input
            className="mt-2 min-h-[46px]"
            id="forgot-email"
            name="email"
            type="email"
            autoComplete="email"
            aria-invalid={Boolean(fieldErrors.email)}
          />
          <FieldError message={fieldErrors.email} />
        </label>
        <SubmitButton pending={pending}>Send reset instructions</SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        <Link className="font-semibold text-brand hover:underline" href="/sign-in">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

export function ResetPasswordForm({
  service = browserAuthService,
  initialResetToken = '',
}: {
  service?: AuthService;
  initialResetToken?: string;
}) {
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [notice, setNotice] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(
      new FormData(event.currentTarget),
    ) as unknown as ResetPasswordValues;
    const errors = errorsFor(resetPasswordSchema, values);
    setFieldErrors(errors ?? {});
    setNotice(undefined);
    if (errors) return;
    setPending(true);
    const result = await service.resetPassword({
      resetToken: values.resetToken,
      password: values.password,
    });
    setPending(false);
    if (!result.ok) setNotice(result.message);
  }

  return (
    <div className="w-full">
      <h1 className="text-3xl font-bold tracking-[-0.035em]">Choose a new password</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        Use the reset token from your email and choose a strong new password.
      </p>
      <form className="mt-7" noValidate onSubmit={submit}>
        {notice && <AuthNotice>{notice}</AuthNotice>}
        <label className="mb-4 block text-sm font-semibold" htmlFor="reset-token">
          Reset token
          <Input
            className="mt-2 min-h-[46px]"
            id="reset-token"
            name="resetToken"
            defaultValue={initialResetToken}
            autoComplete="one-time-code"
            aria-invalid={Boolean(fieldErrors.resetToken)}
          />
          <FieldError message={fieldErrors.resetToken} />
        </label>
        <label className="mb-4 block text-sm font-semibold" htmlFor="reset-password">
          New password
          <Input
            className="mt-2 min-h-[46px]"
            id="reset-password"
            name="password"
            type="password"
            autoComplete="new-password"
            aria-invalid={Boolean(fieldErrors.password)}
          />
          <FieldError message={fieldErrors.password} />
        </label>
        <label
          className="mb-4 block text-sm font-semibold"
          htmlFor="reset-password-confirm"
        >
          Confirm new password
          <Input
            className="mt-2 min-h-[46px]"
            id="reset-password-confirm"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            aria-invalid={Boolean(fieldErrors.confirmPassword)}
          />
          <FieldError message={fieldErrors.confirmPassword} />
        </label>
        <SubmitButton pending={pending}>Save new password</SubmitButton>
      </form>
    </div>
  );
}
