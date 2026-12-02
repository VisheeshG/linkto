"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import NextLink from "next/link";
import { Eye, EyeOff, MailCheck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button, Field, Input, cn } from "@/components/ui";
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

/** Password input with a show/hide toggle, wired like <Field>. */
function PasswordField({
  value,
  onChange,
  mode,
  error,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  mode: Mode;
  error?: string;
  inputRef: React.Ref<HTMLInputElement>;
}) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const showHint = mode === "signup" && !error;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-13 font-medium text-slate-700">
        Password
      </label>
      <div className="relative">
        <Input
          ref={inputRef}
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          aria-describedby={error ? errorId : showHint ? hintId : undefined}
          invalid={Boolean(error)}
          className="h-10 pr-11"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          aria-controls={id}
          className="absolute right-1 top-1/2 inline-flex h-8 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 pointer-coarse:h-9"
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
          <span className="sr-only">Show password</span>
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-13 text-rose-700">
          {error}
        </p>
      )}
      {showHint && (
        <p id={hintId} className="mt-1.5 text-xs leading-5 text-slate-500">
          At least {MIN_PASSWORD_LENGTH} characters.
        </p>
      )}
    </div>
  );
}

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
        className="mt-8 inline-flex h-11 w-full items-center justify-center rounded-lg border border-slate-200 bg-white px-5 text-[15px] font-medium text-slate-800 shadow-xs hover:border-slate-300 hover:bg-slate-50"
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
                New here?{" "}
                <NextLink href="/signup" className="font-medium underline underline-offset-2">
                  Create an account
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

        <PasswordField
          value={password}
          onChange={(v) => {
            setPassword(v);
            clearError("password");
          }}
          mode={mode}
          error={fieldErrors.password}
          inputRef={passwordRef}
        />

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

      <p className={cn("mt-8 border-t border-slate-200 pt-6 text-sm text-slate-600")}>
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
