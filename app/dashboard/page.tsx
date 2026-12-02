"use client";

import { Suspense, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { Dashboard } from "@/components/Dashboard";
import { PageSkeleton } from "@/components/app/AppPage";

export default function DashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return <PageSkeleton label="Loading dashboard" variant="dashboard" />;
  }

  // The dashboard reads ?new=project|brand (useSearchParams needs a boundary).
  return (
    <Suspense fallback={<PageSkeleton label="Loading dashboard" variant="dashboard" />}>
      <Dashboard />
    </Suspense>
  );
}
