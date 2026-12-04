import { AuthProvider } from "@/contexts/AuthContext";

/**
 * Every page that works with the signed-in session: sign in, sign up,
 * password reset and the dashboard. They share one provider, so moving
 * between them (sign in → dashboard) keeps the session already loaded.
 *
 * The public pages stay outside this group so they don't download
 * supabase-js; the home page checks for a session on its own (see
 * components/landing/SignedInRedirect.tsx).
 */
export default function AuthGroupLayout({ children }: { children: React.ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
