import type { ComponentProps } from "react";
import Link from "next/link";

/**
 * A link on the public pages. Paths go through Next's `Link`. A link to a
 * section (`/#faq`, `#how-it-works`) and `mailto:` stay plain links: the
 * browser then jumps to the section itself, so the next Tab starts there
 * instead of back at the link.
 */
export function MarketingLink({ href, ...props }: Omit<ComponentProps<"a">, "href"> & { href: string }) {
  return href.startsWith("/") && !href.includes("#") ? <Link href={href} {...props} /> : <a href={href} {...props} />;
}
