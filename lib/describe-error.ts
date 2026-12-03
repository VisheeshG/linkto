/** Human-readable message for errors from fetch / Supabase (PostgrestError is not an Error). */
export function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return "unknown error";
}

export const OFFLINE_TEXT = "Linkto could not be reached. Check your connection and try again.";
export const SESSION_EXPIRED_TEXT = "Your session has expired. Reload the page or sign in again.";
export const GENERIC_LOAD_TEXT = "Something went wrong on our side. Try again in a moment.";

/** True when the request never got an answer (offline, DNS, CORS, server down). */
export function isNetworkError(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "AuthRetryableFetchError") return true;
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(describeError(error));
}

function isSessionError(error: unknown): boolean {
  const e = error as { status?: unknown; code?: unknown } | null;
  if (e?.status === 401 || e?.code === "PGRST301" || e?.code === "PGRST302") return true;
  return /jwt expired|invalid jwt|jwt/i.test(describeError(error));
}

/**
 * What to tell a person when something could not be loaded. Never the raw
 * error ("TypeError: Failed to fetch", SQL text): only what they can act on.
 */
export function describeLoadFailure(error: unknown): string {
  if (isNetworkError(error)) return OFFLINE_TEXT;
  if (isSessionError(error)) return SESSION_EXPIRED_TEXT;
  return GENERIC_LOAD_TEXT;
}

/**
 * For a failed save: the server's own message when it is meant for people
 * (a validation message), otherwise `fallback`. Network failures always get
 * the plain connection message.
 */
export function describeSaveFailure(error: unknown, fallback: string): string {
  if (isNetworkError(error)) return OFFLINE_TEXT;
  if (isSessionError(error)) return SESSION_EXPIRED_TEXT;
  const text = describeError(error);
  return text === "unknown error" ? fallback : text;
}
