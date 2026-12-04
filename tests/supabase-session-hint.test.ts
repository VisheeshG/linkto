import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { authStorageKey, mayHaveSession, onSessionSavedElsewhere } from "@/lib/supabase-session-hint";

const SUPABASE_URL = "https://abcdefghijklmnop.supabase.co";
const KEY = "sb-abcdefghijklmnop-auth-token";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("authStorageKey", () => {
  it("is the key supabase-js picks by default, so saved sessions stay valid", () => {
    for (const url of [SUPABASE_URL, `${SUPABASE_URL}/`, ` ${SUPABASE_URL} `, "https://auth.example.com", "http://127.0.0.1:54321"]) {
      const client = createClient(url, "anon-key", { auth: { persistSession: false, autoRefreshToken: false } });
      const defaultKey = (client.auth as unknown as { storageKey: string }).storageKey;
      expect(authStorageKey(url), url).toBe(defaultKey);
    }
    expect(authStorageKey(SUPABASE_URL)).toBe(KEY);
  });
});

function stubBrowser({
  hash = "",
  search = "",
  storage = {} as Record<string, string>,
  storageBlocked = false,
} = {}) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
  const localStorage = {
    getItem(key: string) {
      if (storageBlocked) throw new DOMException("The operation is insecure.", "SecurityError");
      return key in storage ? storage[key] : null;
    },
  };
  vi.stubGlobal("window", { localStorage, location: { hash, search } });
}

describe("mayHaveSession", () => {
  it("is false for a visitor with no saved session and a plain address", () => {
    stubBrowser();
    expect(mayHaveSession()).toBe(false);
    stubBrowser({ hash: "#features", search: "?utm_source=newsletter", storage: { "other-key": "1" } });
    expect(mayHaveSession()).toBe(false);
  });

  it("is true when a session is saved", () => {
    stubBrowser({ storage: { [KEY]: '{"access_token":"…"}' } });
    expect(mayHaveSession()).toBe(true);
  });

  it("is true on an email confirmation link, in the hash or the query", () => {
    stubBrowser({ hash: "#access_token=abc&refresh_token=def&type=signup" });
    expect(mayHaveSession()).toBe(true);
    stubBrowser({ search: "?access_token=abc" });
    expect(mayHaveSession()).toBe(true);
  });

  it("is true on a failed link, which supabase-js handles by clearing the session", () => {
    stubBrowser({ hash: "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid" });
    expect(mayHaveSession()).toBe(true);
  });

  it("treats ?code= as a sign-in only when a code verifier was saved (PKCE)", () => {
    stubBrowser({ search: "?code=xyz" });
    expect(mayHaveSession()).toBe(false);
    stubBrowser({ search: "?code=xyz", storage: { [`${KEY}-code-verifier`]: "verifier" } });
    expect(mayHaveSession()).toBe(true);
  });

  it("lets supabase-js decide when storage is blocked or the URL is not configured", () => {
    stubBrowser({ storageBlocked: true });
    expect(mayHaveSession()).toBe(true);
    stubBrowser();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(mayHaveSession()).toBe(true);
  });
});

describe("onSessionSavedElsewhere", () => {
  const storageEvent = (key: string | null, newValue: string | null) =>
    Object.assign(new Event("storage"), { key, newValue });

  it("calls back when another tab saves the session, until stopped", () => {
    stubBrowser();
    const target = new EventTarget();
    vi.stubGlobal("window", target);
    const callback = vi.fn();
    const stop = onSessionSavedElsewhere(callback);

    target.dispatchEvent(storageEvent("unrelated", "1"));
    target.dispatchEvent(storageEvent(KEY, null)); // signed out elsewhere
    target.dispatchEvent(storageEvent(null, null)); // storage cleared
    expect(callback).not.toHaveBeenCalled();

    target.dispatchEvent(storageEvent(KEY, '{"access_token":"…"}'));
    expect(callback).toHaveBeenCalledTimes(1);

    stop();
    target.dispatchEvent(storageEvent(KEY, '{"access_token":"…"}'));
    expect(callback).toHaveBeenCalledTimes(1);
  });
});
