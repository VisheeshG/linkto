/**
 * Plain-language messages for sign-in and sign-up, mapped from Supabase Auth
 * errors. `field` says where the message belongs: next to a field, or above
 * the form when it is about the whole attempt.
 */
export type AuthField = "email" | "password" | "fullName";
export type AuthMessage = { field: AuthField | null; message: string; code: AuthMessageCode };
export type AuthMessageCode =
  | "invalid_credentials"
  | "email_taken"
  | "weak_password"
  | "same_password"
  | "rate_limited"
  | "email_not_confirmed"
  | "invalid_email"
  | "network"
  | "unknown";

export const MIN_PASSWORD_LENGTH = 6;

type ErrorLike = { message?: string; code?: string; status?: number; name?: string } | null | undefined;

export function describeAuthError(error: ErrorLike, mode: "signin" | "signup"): AuthMessage {
  const code = error?.code ?? "";
  const message = (error?.message ?? "").toLowerCase();
  const status = error?.status;

  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return {
      field: null,
      code: "invalid_credentials",
      message: "That email and password don't match an account. Check them and try again.",
    };
  }
  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    message.includes("already registered") ||
    message.includes("already been registered")
  ) {
    return {
      field: "email",
      code: "email_taken",
      message: "An account with this email already exists.",
    };
  }
  // Checked before weak passwords: its message ("New password should be
  // different from the old password.") also contains "password should".
  if (code === "same_password" || message.includes("different from the old password")) {
    return {
      field: "password",
      code: "same_password",
      message: "That is your current password. Choose a new one.",
    };
  }
  if (code === "weak_password" || message.includes("password should")) {
    return {
      field: "password",
      code: "weak_password",
      message:
        mode === "signup"
          ? `Choose a longer password: at least ${MIN_PASSWORD_LENGTH} characters, ideally a few words.`
          : "That password is not accepted. Check it and try again.",
    };
  }
  if (
    status === 429 ||
    code.startsWith("over_") ||
    message.includes("rate limit") ||
    message.includes("too many")
  ) {
    return {
      field: null,
      code: "rate_limited",
      message: "Too many attempts in a short time. Wait a minute, then try again.",
    };
  }
  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return {
      field: null,
      code: "email_not_confirmed",
      message: "Confirm your email first: open the link we sent you, then sign in.",
    };
  }
  if (code === "email_address_invalid" || message.includes("validate email") || message.includes("invalid format")) {
    return { field: "email", code: "invalid_email", message: "Enter an email address like name@company.com." };
  }
  if (
    status === 0 ||
    error?.name === "AuthRetryableFetchError" ||
    message.includes("failed to fetch") ||
    message.includes("network")
  ) {
    return {
      field: null,
      code: "network",
      message: "We couldn't reach Linkto. Check your connection and try again.",
    };
  }
  return {
    field: null,
    code: "unknown",
    message: "Something went wrong on our side. Try again in a moment.",
  };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Checks the form before it is sent; returns one message per field at most. */
export function validateAuthForm(
  values: { email: string; password: string; fullName?: string },
  mode: "signin" | "signup"
): Partial<Record<AuthField, string>> {
  const errors: Partial<Record<AuthField, string>> = {};
  if (mode === "signup" && !values.fullName?.trim()) errors.fullName = "Enter your name.";
  const email = values.email.trim();
  if (!email) errors.email = "Enter your email address.";
  else if (!EMAIL_PATTERN.test(email)) errors.email = "Enter an email address like name@company.com.";
  if (!values.password) errors.password = "Enter your password.";
  else if (mode === "signup" && values.password.length < MIN_PASSWORD_LENGTH)
    errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  return errors;
}

/**
 * After sign-up, Supabase returns a session when the account can be used
 * straight away, and none when the project asks people to confirm their
 * email first.
 */
export function needsEmailConfirmation(data: { session: unknown } | null | undefined): boolean {
  return !data?.session;
}
