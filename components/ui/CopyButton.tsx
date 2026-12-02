"use client";

import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { Button } from "./Button";
import type { ButtonSize, ButtonVariant } from "./button-classes";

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

/**
 * Copies text and confirms right on the button ("Copied"). When the browser
 * refuses (no clipboard permission, insecure context) the button says so
 * ("Couldn't copy") instead of failing silently; select the text by hand then.
 */
export function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  failedLabel = "Couldn't copy",
  iconOnly = false,
  variant = "secondary",
  size = "sm",
  className,
  onCopied,
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  failedLabel?: string;
  iconOnly?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  onCopied?: () => void;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const t = setTimeout(() => setState("idle"), state === "failed" ? 3000 : 1800);
    return () => clearTimeout(t);
  }, [state]);

  const onClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (await copyText(text)) {
      setState("copied");
      onCopied?.();
    } else {
      setState("failed");
    }
  };

  const onDark = variant === "primary" || variant === "danger";
  // On a dark (primary / danger) button the icon stays white; elsewhere it takes the status color.
  const iconClass =
    state === "copied" && !onDark ? "text-emerald-600" : state === "failed" && !onDark ? "text-rose-600" : undefined;
  const icon = state === "copied" ? Check : state === "failed" ? X : Copy;
  const text_ = state === "copied" ? copiedLabel : state === "failed" ? failedLabel : label;

  if (iconOnly) {
    return (
      <>
        <Button
          variant={variant}
          size={size}
          icon={icon}
          iconClassName={iconClass}
          label={text_}
          onClick={onClick}
          className={className}
        />
        <span className="sr-only" aria-live="polite">
          {state === "idle" ? "" : text_}
        </span>
      </>
    );
  }
  return (
    <Button
      variant={variant}
      size={size}
      icon={icon}
      iconClassName={iconClass}
      onClick={onClick}
      className={className}
    >
      <span aria-live="polite">{text_}</span>
    </Button>
  );
}
