import type { Metadata } from "next";
import { defaultTitle, siteConfig } from "@/lib/site-config";
import { LinktoLanding } from "@/components/landing/LinktoLanding";
import { SignedInRedirect } from "@/components/landing/SignedInRedirect";

export const metadata: Metadata = {
  title: defaultTitle,
  description: siteConfig.description,
  alternates: { canonical: "/" },
  openGraph: {
    title: defaultTitle,
    description: siteConfig.description,
    url: "/",
  },
};

export default function HomePage() {
  return (
    <>
      <SignedInRedirect />
      <LinktoLanding />
    </>
  );
}
