"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { mayHaveSession, onSessionSavedElsewhere } from "@/lib/supabase-session-hint";

/**
 * Sends signed-in visitors from the landing page to their dashboard. The page
 * itself stays server-rendered, so crawlers and link previews see it in full.
 *
 * supabase-js is loaded only when a session may exist, so signed-out visitors
 * never download it here.
 */
export function SignedInRedirect() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      import("@/lib/supabase")
        .then(({ supabase }) => supabase.auth.getSession())
        .then(({ data }) => {
          if (!cancelled && data.session) router.replace("/dashboard");
        })
        // Couldn't load supabase-js or read the session: stay on the landing page.
        .catch(() => {});
    };

    if (mayHaveSession()) check();
    // Signing in from another tab: follow it to the dashboard, as before.
    const stopListening = onSessionSavedElsewhere(check);
    return () => {
      cancelled = true;
      stopListening();
    };
  }, [router]);

  return null;
}
