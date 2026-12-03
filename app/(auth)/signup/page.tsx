"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { Auth } from "@/components/Auth";
import { AuthFormSkeleton, AuthLayout } from "@/components/marketing/AuthLayout";

export default function SignupPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) router.replace("/dashboard");
  }, [loading, user, router]);

  if (loading || user) {
    return (
      <AuthLayout>
        <AuthFormSkeleton fields={3} />
      </AuthLayout>
    );
  }

  return <Auth mode="signup" />;
}
