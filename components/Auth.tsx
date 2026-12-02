"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import NextLink from "next/link";
import { MailCheck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button, Field, Input, PasswordInput, buttonClasses } from "@/components/ui";
import { AuthLayout } from "@/components/marketing/AuthLayout";
import {
  MIN_PASSWORD_LENGTH,
  describeAuthError,
  validateAuthForm,
  type AuthField,
  type AuthMessageCode,
} from "@/components/marketing/auth-messages";

type Mode = "signin" | "signup";
type FieldErrors = Partial<Record<AuthField, string>>;

function CheckInbox({ email }: { email: string }) {
  // The form that had focus is gone: move focus to the new heading.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <div>
      <MailCheck className="h-6 w-6 text-slate-500" aria-hidden />
      <h1 ref={headingRef} tabIndex={-1} className="mt-4 text-2xl font-semibold tracking-tight text-slate-900 outline-none">
        Check your inbox
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-600" role="status">
        We sent a confirmation link to <span className="font-medium text-slate-900">{email}</span>. Open
        it to finish creating your account, then sign in.
      </p>
      <p className="mt-4 text-13 leading-5 text-slate-500">
        Nothing there after a few minutes? Look in spam or promotions, or sign up again with the
        right address.
      </p>
      <NextLink
        href="/login"
        className={buttonClasses({ variant: "secondary", size: "lg", className: "mt-8 w-full" })}
      >
        Back to sign in
      </NextLink>
    </div>
  );
}

/** Sign-in and sign-up form. Errors show in place, in plain language. */
export function Auth({ mode = "signin" }: { mode?: Mode }) {
  const isSignUp = mode === "signup";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<{ message: string; code: AuthMessageCode } | null>(null);
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const refs: Record<AuthField, React.RefObject<HTMLInputElement | null>> = {
    fullName: nameRef,
    email: emailRef,
    password: passwordRef,
  };

  const router = useRouter();
  const { signUp, signIn } = useAuth();

  const focusFirst = (errors: FieldErrors) => {
    const first = (["fullName", "email", "password"] as AuthField[]).find((f) => errors[f]);
    if (first) refs[first].current?.focus();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setEmailTaken(false);
    const errors = validateAuthForm({ email, password, fullName }, mode);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirst(errors);
      return;
    }

    setLoading(true);
    const trimmedEmail = email.trim();
    try {
      if (isSignUp) {
        const { error, needsEmailConfirmation } = await signUp(trimmedEmail, password, fullName.trim());
        if (error) throw error;
        if (needsEmailConfirmation) {
          setSentTo(trimmedEmail);
          setLoading(false);
          return;
        }
      } else {
        const { error } = await signIn(trimmedEmail, password);
        if (error) throw error;
      }
      // Signed in: the dashboard opening is the confirmation. Stay "loading"
      // until it does, so the button can't be pressed twice.
      router.replace("/dashboard");
    } catch (err) {
      const described = describeAuthError(err as { message?: string; code?: string; status?: number }, mode);
      setEmailTaken(described.code === "email_taken");
      if (described.field) {
        const next = { [described.field]: described.message };
        setFieldErrors(next);
        focusFirst(next);
      } else {
        setFormError({ message: described.message, code: described.code });
      }
      setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <AuthLayout>
        <CheckInbox email={sentTo} />
      </AuthLayout>
    );
  }

  const clearError = (field: AuthField) =>
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));

  return (
    <AuthLayout>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
        {isSignUp ? "Create your account" : "Sign in to Linkto"}
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        {isSignUp
          ? "Free to start. Make your first creator links in a few minutes."
          : "Use the email and password you signed up with."}
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
        {formError && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm leading-5 text-rose-800">
            {formError.message}
            {formError.code === "invalid_credentials" && (
              <>
                {" "}
                <NextLink
                  href={`/forgot-password${email.trim() ? `?email=${encodeURIComponent(email.trim())}` : ""}`}
                  className="font-medium underline underline-offset-2"
                >
                  Reset your password
                </NextLink>{" "}
                or{" "}
                <NextLink href="/signup" className="font-medium underline underline-offset-2">
                  create an account
                </NextLink>
                .
              </>
            )}
          </div>
        )}

        {isSignUp && (
          <Field label="Your name" error={fieldErrors.fullName}>
            <Input
              ref={nameRef}
              type="text"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                clearError("fullName");
              }}
              autoComplete="name"
              className="h-10"
            />
          </Field>
        )}

        <Field
          label="Email"
          error={
            fieldErrors.email ? (
              <>
                {fieldErrors.email}
                {emailTaken && (
                  <>
                    {" "}
                    <NextLink href="/login" className="font-medium underline underline-offset-2">
                      Sign in instead
                    </NextLink>
                    .
                  </>
                )}
              </>
            ) : undefined
          }
        >
          <Input
            ref={emailRef}
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearError("email");
            }}
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            className="h-10"
          />
        </Field>

        <Field
          label="Password"
          error={fieldErrors.password}
          hint={isSignUp ? `At least ${MIN_PASSWORD_LENGTH} characters.` : undefined}
        >
          <PasswordInput
            ref={passwordRef}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              clearError("password");
            }}
            autoComplete={isSignUp ? "new-password" : "current-password"}
            className="h-10"
          />
        </Field>

        {!isSignUp && (
          <p className="-mt-3 text-right text-13">
            <NextLink
              href={`/forgot-password${email.trim() ? `?email=${encodeURIComponent(email.trim())}` : ""}`}
              className="inline-flex min-h-8 items-center font-medium text-primary-700 hover:text-primary-800 hover:underline"
            >
              Forgot password?
            </NextLink>
          </p>
        )}

        <Button type="submit" size="lg" loading={loading} className="w-full">
          {isSignUp ? "Create account" : "Sign in"}
        </Button>

        {isSignUp && (
          <p className="text-center text-xs leading-5 text-slate-500">
            By creating an account you agree to the{" "}
            <NextLink href="/terms" className="font-medium text-primary-700 hover:underline">
              Terms
            </NextLink>{" "}
            and{" "}
            <NextLink href="/privacy" className="font-medium text-primary-700 hover:underline">
              Privacy policy
            </NextLink>
            .
          </p>
        )}
      </form>

      <p className="mt-8 border-t border-slate-200 pt-6 text-sm text-slate-600">
        {isSignUp ? "Already have an account? " : "New to Linkto? "}
        <NextLink
          href={isSignUp ? "/login" : "/signup"}
          className="font-medium text-primary-700 hover:text-primary-800 hover:underline"
        >
          {isSignUp ? "Sign in" : "Create an account"}
        </NextLink>
      </p>
    </AuthLayout>
  );
}
