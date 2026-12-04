/**
 * Lets public pages tell "certainly signed out" from "maybe signed in" without
 * downloading supabase-js. Nothing here may import @supabase/*.
 */

/**
 * The localStorage key the browser client keeps the session under. It is the
 * name supabase-js picks by default (`sb-<project ref>-auth-token`), and
 * lib/supabase.ts passes it explicitly so the two can't drift apart.
 */
export function authStorageKey(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl.trim()).hostname.split(".")[0]}-auth-token`;
}

/** This app's key, or null when the Supabase URL is missing or malformed. */
function appAuthStorageKey(): string | null {
  try {
    return authStorageKey(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
  } catch {
    return null;
  }
}

/**
 * True when this browser may have a Supabase session: one saved by an earlier
 * visit, or one arriving in the address (an email confirmation link, which
 * supabase-js signs in from on load). False means signed out for sure.
 */
export function mayHaveSession(): boolean {
  const key = appAuthStorageKey();
  if (!key) return true; // Unknown key: let supabase-js decide.
  try {
    if (window.localStorage.getItem(key) !== null) return true;

    // The same checks supabase-js makes before reading a session from the URL;
    // query parameters win over the hash, as there.
    const params = new URLSearchParams(window.location.hash.slice(1));
    new URLSearchParams(window.location.search).forEach((value, name) => params.set(name, value));
    if (params.get("access_token") || params.get("error_description")) return true;
    return Boolean(params.get("code") && window.localStorage.getItem(`${key}-code-verifier`));
  } catch {
    // Storage blocked: let supabase-js decide.
    return true;
  }
}

/**
 * Calls `callback` when another tab saves a session (signs in or refreshes
 * it). Returns a function that stops listening.
 */
export function onSessionSavedElsewhere(callback: () => void): () => void {
  const key = appAuthStorageKey();
  const onStorage = (e: StorageEvent) => {
    if (key && e.key === key && e.newValue) callback();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
