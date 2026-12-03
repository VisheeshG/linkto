import { extendTailwindMerge } from "tailwind-merge";

// Teach the merger our custom tokens (app/globals.css). Without this it reads
// `text-13` as a text color and silently drops it, or the real color, when
// both are present.
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["13", "11"],
      shadow: ["card", "raised", "pop", "dialog"],
      ease: ["out-quint"],
      animate: ["pop-in", "fade-in", "rise-in"],
    },
  },
});

/**
 * Joins class names, skipping falsy values. Later classes win over earlier
 * ones that set the same property, so a component's defaults can be
 * overridden through `className` (e.g. `h-8` over a default `h-9`).
 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return merge(classes.filter(Boolean).join(" "));
}
