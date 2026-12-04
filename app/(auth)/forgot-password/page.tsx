import type { Metadata } from "next";
import { Suspense } from "react";
import { ForgotPassword } from "@/components/PasswordReset";
import { AuthFormSkeleton, AuthLayout } from "@/components/marketing/AuthLayout";

export const metadata: Metadata = {
  title: "Reset your password",
  description: "Get a link to choose a new password for your Linkto account.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <AuthLayout panelOnPhones={false}>
          <AuthFormSkeleton fields={1} />
        </AuthLayout>
      }
    >
      <ForgotPassword />
    </Suspense>
  );
}
