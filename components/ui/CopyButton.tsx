"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, type ButtonSize, type ButtonVariant } from "./Button";

/** Writes to the clipboard, falling back to a hidden textarea on older / insecure contexts. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** Copies text and confirms right on the button ("Copied"). */
export function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  iconOnly = false,
  variant = "secondary",
  size = "sm",
  className,
  onCopied,
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  iconOnly?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  onCopied?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  const onClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (await copyText(text)) {
      setCopied(true);
      onCopied?.();
    }
  };

  // On a dark (primary / danger) button the check stays white; elsewhere it turns green.
  const copiedIconClass =
    copied && variant !== "primary" && variant !== "danger" ? "text-emerald-600" : undefined;

  if (iconOnly) {
    return (
      <Button
        variant={variant}
        size={size}
        icon={copied ? Check : Copy}
        iconClassName={copiedIconClass}
        label={copied ? copiedLabel : label}
        onClick={onClick}
        className={className}
      />
    );
  }
  return (
    <Button
      variant={variant}
      size={size}
      icon={copied ? Check : Copy}
      iconClassName={copiedIconClass}
      onClick={onClick}
      className={className}
    >
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </Button>
  );
}
