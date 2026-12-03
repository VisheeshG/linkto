"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { KeyRound, LogOut, Mail, Trash2, UserRound } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { AppPage } from "@/components/app/AppPage";
import { Button, Card, CardHeader, ConfirmDialog, Field, Input, PageHeader, PasswordInput, buttonClasses } from "@/components/ui";
import { CONTACT_EMAIL } from "@/components/marketing/nav";
import { MIN_PASSWORD_LENGTH, describeAuthError } from "@/components/marketing/auth-messages";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function FormAlert({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-13 leading-5 text-rose-800">
      {children}
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-13 leading-5 text-slate-700">
      {children}
    </p>
  );
}

function ProfileCard({ user }: { user: User }) {
  const initialName = ((user.user_metadata?.full_name as string | undefined) ?? "").trim();
  const [name, setName] = useState(initialName);
  const [savedName, setSavedName] = useState(initialName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Enter your name.");
      nameRef.current?.focus();
      return;
    }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ data: { full_name: trimmed } });
    if (!error) {
      // Keep the profile row in step; the account menu reads the auth metadata.
      await supabase.from("profiles").update({ full_name: trimmed }).eq("id", user.id);
    }
    setSaving(false);
    if (error) {
      setFormError(describeAuthError(error, "signin").message);
      return;
    }
    setSavedName(trimmed);
    setName(trimmed);
    toast.success("Name saved");
  };

  return (
    <Card>
      <CardHeader title="Your name" icon={UserRound} description="Shown in the account menu." />
      <form onSubmit={submit} noValidate className="space-y-4">
        {formError && <FormAlert>{formError}</FormAlert>}
        <Field label="Name" error={nameError ?? undefined}>
          <Input
            ref={nameRef}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(null);
            }}
            autoComplete="name"
            className="sm:max-w-sm"
          />
        </Field>
        <Button type="submit" variant="secondary" loading={saving} disabled={name.trim() === savedName}>
          Save name
        </Button>
      </form>
    </Card>
  );
}

function EmailCard({ user }: { user: User }) {
  const current = user.email ?? "";
  const [email, setEmail] = useState(current);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingTo, setPendingTo] = useState<string | null>(user.new_email ?? null);
  const [saving, setSaving] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = email.trim();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setEmailError(trimmed ? "Enter an email address like name@company.com." : "Enter your email address.");
      emailRef.current?.focus();
      return;
    }
    setSaving(true);
    const { error } = await supabase.auth.updateUser(
      { email: trimmed },
      { emailRedirectTo: `${window.location.origin}/dashboard/account` }
    );
    setSaving(false);
    if (error) {
      const described = describeAuthError(error, "signup");
      if (described.field === "email") {
        setEmailError(described.message);
        emailRef.current?.focus();
      } else setFormError(described.message);
      return;
    }
    setPendingTo(trimmed);
  };

  return (
    <Card>
      <CardHeader title="Email" icon={Mail} description="You sign in with this address. Reset links are sent here." />
      <form onSubmit={submit} noValidate className="space-y-4">
        {formError && <FormAlert>{formError}</FormAlert>}
        {pendingTo && (
          <Notice>
            We sent a confirmation link to <span className="font-medium text-slate-900">{pendingTo}</span>. Your
            sign-in email changes when you open it; until then keep using {current}.
          </Notice>
        )}
        <Field label="Email address" error={emailError ?? undefined}>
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
            className="sm:max-w-sm"
          />
        </Field>
        <Button
          type="submit"
          variant="secondary"
          loading={saving}
          disabled={email.trim().toLowerCase() === current.toLowerCase()}
        >
          Change email
        </Button>
      </form>
    </Card>
  );
}

function PasswordCard() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const next: typeof errors = {};
    if (!password) next.password = "Enter a new password.";
    else if (password.length < MIN_PASSWORD_LENGTH) next.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
    if (!next.password && confirm !== password) next.confirm = "The two passwords don't match.";
    setErrors(next);
    if (next.password) return passwordRef.current?.focus();
    if (next.confirm) return confirmRef.current?.focus();
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) {
      const described = describeAuthError(error, "signup");
      if (described.field === "password") {
        setErrors({ password: described.message });
        passwordRef.current?.focus();
      } else setFormError(described.message);
      return;
    }
    setPassword("");
    setConfirm("");
    toast.success("Password changed");
  };

  return (
    <Card>
      <CardHeader title="Password" icon={KeyRound} description="Choose a new password. You stay signed in here." />
      <form onSubmit={submit} noValidate className="space-y-4">
        {formError && <FormAlert>{formError}</FormAlert>}
        <div className="grid gap-4 sm:max-w-sm">
          <Field label="New password" error={errors.password} hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
            <PasswordInput
              ref={passwordRef}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setErrors((p) => ({ ...p, password: undefined }));
              }}
              autoComplete="new-password"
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
            />
          </Field>
        </div>
        <Button type="submit" variant="secondary" loading={saving}>
          Change password
        </Button>
      </form>
    </Card>
  );
}

function SessionsCard() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);

  return (
    <Card>
      <CardHeader
        title="Signed-in devices"
        icon={LogOut}
        description="Lost a phone or used a shared computer? Sign out everywhere, including here."
      />
      <Button variant="secondary" onClick={() => setConfirming(true)}>
        Sign out on all devices
      </Button>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Sign out on all devices?"
        description="Every browser and phone signed in to this account, including this one, will need the password again. Shared report links keep working."
        confirmLabel="Sign out everywhere"
        tone="primary"
        onConfirm={async () => {
          const { error } = await supabase.auth.signOut({ scope: "global" });
          if (error) return "We couldn't sign you out everywhere. Check your connection and try again.";
          setConfirming(false);
          router.replace("/login");
        }}
      />
    </Card>
  );
}

function DeleteCard({ email }: { email: string }) {
  const subject = encodeURIComponent("Delete my Linkto account");
  const body = encodeURIComponent(`Please delete the Linkto account for ${email} and all of its data.`);
  return (
    <Card>
      <CardHeader
        title="Delete account"
        icon={Trash2}
        description="Removes your brands, projects, links, click history and shared reports for good."
      />
      <p className="text-13 leading-5 text-slate-600">
        Email us from {email || "your account address"} and we&apos;ll delete it and reply when it&apos;s done.
        Download any reports you want to keep first.
      </p>
      <a
        href={`mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`}
        className={buttonClasses({ variant: "secondary", className: "mt-4 text-rose-700 hover:text-rose-800" })}
      >
        Ask to delete my account
      </a>
    </Card>
  );
}

/** Account settings: name, email, password, sessions and deletion. */
export function AccountSettings() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <AppPage crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Account" }]} className="max-w-3xl">
      <PageHeader title="Account" description="Your sign-in details. Changes apply to every device." />
      <div className="space-y-4">
        <ProfileCard user={user} />
        <EmailCard user={user} />
        <PasswordCard />
        <SessionsCard />
        <DeleteCard email={user.email ?? ""} />
      </div>
    </AppPage>
  );
}
