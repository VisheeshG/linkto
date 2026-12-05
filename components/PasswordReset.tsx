"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import NextLink from "next/link";
import { KeyRound, MailCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Button, Field, Input, PasswordInput, buttonClasses } from "@/components/ui";
import { AuthLayout } from "@/components/marketing/AuthLayout";
import { LogoLoader } from "@/components/LogoLoader";
import { MIN_PASSWORD_LENGTH, describeAuthError } from "@/components/marketing/auth-messages";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function FormAlert({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm leading-5 text-rose-800">
      {children}
    </div>
  );
}

function BackToSignIn() {
  return (
    <p className="mt-8 border-t border-slate-200 pt-6 text-sm text-slate-600">
      Remembered it?{" "}
      <NextLink href="/login" className="font-medium text-primary-700 hover:text-primary-800 hover:underline">
        Back to sign in
      </NextLink>
    </p>
  );
}

/** Asks for the account email and sends a link to choose a new password. */
export function ForgotPassword() {
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (sentTo) headingRef.current?.focus();
  }, [sentTo]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = email.trim();
    if (!trimmed || !EMAIL_PATTERN.test(trimmed)) {
      setEmailError(trimmed ? "Enter an email address like name@company.com." : "Enter your email address.");
      emailRef.current?.focus();
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    if (error) {
      const described = describeAuthError(error, "signin");
      if (described.field === "email") {
        setEmailError(described.message);
        emailRef.current?.focus();
      } else {
        setFormError(described.message);
      }
      return;
    }
    setSentTo(trimmed);
  };

  if (sentTo) {
    return (
      <AuthLayout panelOnPhones={false}>
        <MailCheck className="h-6 w-6 text-slate-500" aria-hidden />
        <h1 ref={headingRef} tabIndex={-1} className="mt-4 text-2xl font-semibold tracking-tight text-slate-900 outline-none">
          Check your inbox
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600" role="status">
          If <span className="font-medium text-slate-900">{sentTo}</span> has a Linkto account, we sent it a link to
          choose a new password. The link works once and expires after an hour.
        </p>
        <p className="mt-4 text-13 leading-5 text-slate-500">
          Nothing there after a few minutes? Look in spam or promotions, or try another address you might have used.
        </p>
        <NextLink href="/login" className={buttonClasses({ variant: "secondary", size: "lg", className: "mt-8 w-full" })}>
          Back to sign in
        </NextLink>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout panelOnPhones={false}>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Reset your password</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Enter the email you sign in with and we&apos;ll send you a link to choose a new password.
      </p>
      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
        {formError && <FormAlert>{formError}</FormAlert>}
        <Field label="Email" error={emailError ?? undefined}>
          <Input
            ref={emailRef}
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setEmailError(null);
            }}
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            className="h-10"
          />
        </Field>
        <Button type="submit" size="lg" loading={loading} className="w-full">
          Send reset link
        </Button>
      </form>
      <BackToSignIn />
    </AuthLayout>
  );
}

type RecoveryState = "checking" | "ready" | "invalid";

/**
 * Where the emailed reset link lands. Supabase signs the person in from the
 * link (a recovery session); they choose a new password and go on to the
 * dashboard.
 */
export function ResetPassword() {
  const router = useRouter();
  const [state, setState] = useState<RecoveryState>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    // The link carries the session in the URL; supabase-js reads it on load
    // and reports PASSWORD_RECOVERY (or SIGNED_IN) once it has.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        setState("ready");
      }
    });
    const hasLinkError = /error_code=|error=/.test(window.location.hash + window.location.search);
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled) return;
      if (session && !hasLinkError) setState("ready");
      else setState((s) => (s === "ready" ? s : "invalid"));
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const next: typeof errors = {};
    if (!password) next.password = "Enter a new password.";
    else if (password.length < MIN_PASSWORD_LENGTH) next.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
    if (!next.password && confirm !== password) next.confirm = "The two passwords don't match.";
    setErrors(next);
    if (next.password) return passwordRef.current?.focus();
    if (next.confirm) return confirmRef.current?.focus();

    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      const described = describeAuthError(error, "signup");
      if (described.field === "password") {
        setErrors({ password: described.message });
        passwordRef.current?.focus();
      } else {
        setFormError(described.message);
      }
      setLoading(false);
      return;
    }
    router.replace("/dashboard");
  };

  // Checking the reset link: it may open the form or say the link has expired.
  if (state === "checking") {
    return (
      <AuthLayout panelOnPhones={false}>
        <div className="flex min-h-72 items-center justify-center">
          <LogoLoader label="Checking your reset link" />
        </div>
      </AuthLayout>
    );
  }

  if (state === "invalid") {
    return (
      <AuthLayout panelOnPhones={false}>
        <KeyRound className="h-6 w-6 text-slate-500" aria-hidden />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">This reset link has expired</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Reset links work once and only for an hour. Ask for a new one and use the latest email.
        </p>
        <NextLink href="/forgot-password" className={buttonClasses({ variant: "primary", size: "lg", className: "mt-8 w-full" })}>
          Send a new link
        </NextLink>
        <BackToSignIn />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout panelOnPhones={false}>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Choose a new password</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">You&apos;ll stay signed in on this device.</p>
      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
        {formError && <FormAlert>{formError}</FormAlert>}
        <Field label="New password" error={errors.password} hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
          <PasswordInput
            ref={passwordRef}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setErrors((p) => ({ ...p, password: undefined }));
            }}
            autoComplete="new-password"
            className="h-10"
          />
        </Field>
        <Field label="Repeat new password" error={errors.confirm}>
          <PasswordInput
            ref={confirmRef}
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              setErrors((p) => ({ ...p, confirm: undefined }));
            }}
            autoComplete="new-password"
            className="h-10"
          />
        </Field>
        <Button type="submit" size="lg" loading={loading} className="w-full">
          Save new password
        </Button>
      </form>
    </AuthLayout>
  );
}
