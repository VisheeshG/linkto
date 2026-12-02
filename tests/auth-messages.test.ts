import { describe, expect, it } from "vitest";
import {
  describeAuthError,
  needsEmailConfirmation,
  validateAuthForm,
} from "@/components/marketing/auth-messages";

describe("describeAuthError", () => {
  it("explains wrong credentials above the form", () => {
    const m = describeAuthError({ code: "invalid_credentials", message: "Invalid login credentials", status: 400 }, "signin");
    expect(m).toMatchObject({ field: null, code: "invalid_credentials" });
    expect(m.message).toMatch(/don't match/);
  });

  it("puts an already registered email next to the email field", () => {
    expect(describeAuthError({ code: "user_already_exists", message: "User already registered" }, "signup")).toMatchObject({
      field: "email",
      code: "email_taken",
    });
    // Older servers send only the message.
    expect(describeAuthError({ message: "User already registered" }, "signup").code).toBe("email_taken");
  });

  it("asks for a longer password on sign-up", () => {
    const m = describeAuthError({ code: "weak_password", message: "Password should be at least 6 characters." }, "signup");
    expect(m.field).toBe("password");
    expect(m.message).toMatch(/at least 6 characters/);
  });

  it("says when the new password is the current one, not that it is too short", () => {
    const sent = { code: "same_password", message: "New password should be different from the old password." };
    expect(describeAuthError(sent, "signup")).toMatchObject({ field: "password", code: "same_password" });
    expect(describeAuthError(sent, "signup").message).not.toMatch(/longer/);
    // Older servers send only the message.
    expect(describeAuthError({ message: sent.message }, "signup").code).toBe("same_password");
  });

  it("recognises rate limits by status or code", () => {
    expect(describeAuthError({ status: 429, message: "Request rate limit reached" }, "signin").code).toBe("rate_limited");
    expect(describeAuthError({ code: "over_email_send_rate_limit", message: "x" }, "signup").code).toBe("rate_limited");
  });

  it("handles unconfirmed email, bad format and network failures", () => {
    expect(describeAuthError({ code: "email_not_confirmed", message: "Email not confirmed" }, "signin").code).toBe(
      "email_not_confirmed"
    );
    expect(describeAuthError({ message: "Unable to validate email address: invalid format" }, "signup")).toMatchObject({
      field: "email",
      code: "invalid_email",
    });
    expect(describeAuthError({ name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 }, "signin").code).toBe(
      "network"
    );
  });

  it("never shows the raw server message for unknown errors", () => {
    const m = describeAuthError({ message: "duplicate key value violates unique constraint" }, "signup");
    expect(m.code).toBe("unknown");
    expect(m.message).not.toMatch(/duplicate key/);
    expect(describeAuthError(null, "signin").code).toBe("unknown");
  });
});

describe("validateAuthForm", () => {
  it("requires every field on sign-up", () => {
    expect(validateAuthForm({ email: "", password: "", fullName: " " }, "signup")).toEqual({
      fullName: "Enter your name.",
      email: "Enter your email address.",
      password: "Enter your password.",
    });
  });

  it("checks the email shape and the password length", () => {
    const errors = validateAuthForm({ email: "asha@", password: "12345", fullName: "Asha" }, "signup");
    expect(errors.email).toMatch(/name@company.com/);
    expect(errors.password).toMatch(/at least 6/);
  });

  it("does not apply the length rule when signing in", () => {
    expect(validateAuthForm({ email: " demo@linkto.test ", password: "123" }, "signin")).toEqual({});
  });
});

describe("needsEmailConfirmation", () => {
  it("is true when sign-up returned no session", () => {
    expect(needsEmailConfirmation({ session: null })).toBe(true);
    expect(needsEmailConfirmation(null)).toBe(true);
  });
  it("is false when a session came back", () => {
    expect(needsEmailConfirmation({ session: { access_token: "t" } })).toBe(false);
  });
});
