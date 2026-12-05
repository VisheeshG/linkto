"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { Auth } from "@/components/Auth";
import { LogoLoader } from "@/components/LogoLoader";
import { AuthFormSkeleton, AuthLayout } from "@/components/marketing/AuthLayout";

export default function SignupPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) router.replace("/dashboard");
  }, [loading, user, router]);

  // Already signed in: the k draws while the dashboard opens.
  if (user) {
    return (
      <AuthLayout>
        <div className="flex min-h-72 items-center justify-center">
          <LogoLoader label="Opening your dashboard" />
        </div>
      </AuthLayout>
    );
  }
  if (loading) {
    return (
      <AuthLayout>
        <AuthFormSkeleton fields={3} />
      </AuthLayout>
    );
  }

  return <Auth mode="signup" />;
}
