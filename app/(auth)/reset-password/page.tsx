import type { Metadata } from "next";
import { ResetPassword } from "@/components/PasswordReset";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return <ResetPassword />;
}
